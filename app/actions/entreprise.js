'use server'

import pool from '@/config/db';

const ESE_PANEL = ['ECO', 'ART', 'SOC', 'IDR', 'GEQ', 'KNW', 'GHG', 'NRG', 'WAT', 'MAT', 'WAS', 'HAZ'];

// Retourne les données de l'unité légale + son empreinte (ESE + hors-ESE)
export async function getLegalUnitData(siren) {
  const [unitResult, footprintResult] = await Promise.all([
    pool.query(
      `SELECT
        ul.siren,
        COALESCE(
          NULLIF(TRIM(ul.denominationunitelegale), ''),
          NULLIF(TRIM(CONCAT(ul.prenom1unitelegale, ' ', ul.nomusageunitelegale)), ''),
          NULLIF(TRIM(ul.prenom1unitelegale), '')
        )                                                   AS denomination,
        ul.activiteprincipaleunitelegale                    AS "activitePrincipaleCode",
        naf.libelle                                         AS "activitePrincipaleLibelle",
        ul.trancheeffectifsunitelegale                      AS "trancheEffectifs",
        (ul.economiesocialesolidaireunitelegale = 'O')      AS "economieSocialeSolidaire",
        (ul.societemissionunitelegale = 'O')                AS "societeMission",
        (ul.statutdiffusionunitelegale = 'O')               AS "statutdiffusion",
        e.codepostaletablissement                           AS "codeCommuneSiege",
        e.libellecommuneetablissement                       AS "communeSiege",
        -- Same rule as the API: craft sector (NAFA, on the APE) or an *active*
        -- establishment at the Répertoire des Métiers (not sirene.registremetiers,
        -- which also keeps sirens whose RM establishments are all closed).
        (aa.code IS NOT NULL OR EXISTS (
          SELECT 1 FROM sirene.etablissements etabRm
          WHERE etabRm.siren = ul.siren
            AND etabRm.etatadministratifetablissement = 'A'
            AND etabRm.activiteprincipaleregistremetiersetablissement IS NOT NULL
            AND etabRm.activiteprincipaleregistremetiersetablissement <> ''
        ))                                                  AS "hasCraftedActivities",
        (aa.flag = 'P')                                     AS "hasPartialCraftedActivities"
      FROM sirene.uniteslegales ul
      LEFT JOIN sirene.etablissements e
        ON e.siren = ul.siren
        AND e.etablissementsiege = 'true'
        AND e.etatadministratifetablissement = 'A'
      LEFT JOIN sirene.activiteprincipale_nafrev2 naf
        ON naf.code = ul.activiteprincipaleunitelegale
      LEFT JOIN sirene.activiteartisanale aa
        ON aa.code = ul.activiteprincipaleunitelegale
      WHERE ul.siren = $1`,
      [siren]
    ),
    pool.query(
      `SELECT DISTINCT ON (indic)
        indic, year, value, flag, uncertainty, info, source, origin,
        TO_CHAR(lastupdate, 'YYYY-MM-DD') AS lastupdate
       FROM footprints.uniteslegales
       WHERE siren = $1
       ORDER BY indic, year DESC, lastupdate DESC`,
      [siren]
    ),
  ]);

  if (unitResult.rows.length === 0) return null;

  const legalUnit = unitResult.rows[0];

  const footprint = {};
  const additionnalData = {};

  for (const row of footprintResult.rows) {
    const entry = {
      value: row.value,
      flag: row.flag,
      uncertainty: row.uncertainty,
      year: row.year,
      info: row.info,
      source: row.source,
      origin: row.origin,
      lastupdate: row.lastupdate,
    };
    if (ESE_PANEL.includes(row.indic)) {
      footprint[row.indic] = entry;
    } else {
      additionnalData[row.indic] = entry;
    }
  }

  return { legalUnit, footprint, additionnalData };
}

// undefined_table, insufficient_privilege
const LABELS_UNAVAILABLE = ['42P01', '42501'];

// Labels, certifications, engagements et statuts en cours de l'unité légale :
// une ligne par label, tous établissements confondus (même règle que l'API).
export async function getLegalUnitLabels(siren) {
  // sv-SE : AAAA-MM-JJ
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

  try {
    const result = await pool.query(
      `SELECT
         l.code, l.libelle, l.type, l.organisme,
         l.source_url AS "sourceUrl",
         -- Une ligne sans date de fin : pas de fin annoncée pour l'ensemble
         CASE WHEN bool_and(e.datefin IS NOT NULL) THEN MAX(e.datefin)::text END AS "dateFin"
       FROM sirene.entrepriseslabels e
       JOIN sirene.labels l ON l.code = e.label
       WHERE e.siren = $1
         AND (e.datedebut IS NULL OR e.datedebut <= $2::date)
         -- EVE : sans date de fin, on suit le statut annoncé par l'ADEME
         AND (e.datefin >= $2::date OR (e.datefin IS NULL AND e.details->>'encours' IS DISTINCT FROM 'false'))
       GROUP BY l.code
       ORDER BY l.libelle`,
      [siren, today]
    );
    return result.rows;
  } catch (err) {
    // Tables absentes ou illisibles sur cette base : la fiche s'affiche sans labels
    if (!LABELS_UNAVAILABLE.includes(err.code)) throw err;
    console.error('Labels unavailable, returning none:', err.message);
    return [];
  }
}

// Historique de l'empreinte de l'unité légale (toutes années, indicateurs ESE publiés)
export async function getLegalUnitHistory(siren) {
  const result = await pool.query(
    `SELECT indic, year, value, flag, uncertainty
     FROM footprints.uniteslegales
     WHERE siren = $1
       AND flag IN ('p', 'e')
       AND indic = ANY($2)
     ORDER BY indic, year ASC`,
    [siren, ESE_PANEL]
  );

  const history = {};
  for (const row of result.rows) {
    if (!history[row.indic]) history[row.indic] = [];
    history[row.indic].push({ year: row.year, value: row.value, flag: row.flag, uncertainty: row.uncertainty });
  }
  return history;
}

// Empreinte par défaut du secteur (code sur 2 chiffres)
export async function getDivisionFootprint(code) {
  const result = await pool.query(
    `SELECT indic, value, uncertainty, year, source, info
     FROM defaultdata.divisionsdata
     WHERE code = $1 AND aggregate = 'PRD' AND area = 'FRA'
     ORDER BY indic, year DESC`,
    [code]
  );

  const footprint = {};
  for (const row of result.rows) {
    if (!footprint[row.indic]) {
      footprint[row.indic] = {
        value: row.value,
        uncertainty: row.uncertainty,
        year: row.year,
        source: row.source,
        info: row.info,
      };
    }
  }
  return footprint;
}

// Données historiques sectorielles (macro_fpt_a88)
export async function getHistoricalDivisionFootprint(division) {
  const result = await pool.query(
    `SELECT indic, year, value, flag, currency
     FROM macrodata.macro_fpt_a88
     WHERE division = $1 AND aggregate = 'PRD' AND area = 'FRA'
     ORDER BY indic, year`,
    [division]
  );

  const historical = {};
  for (const row of result.rows) {
    if (!historical[row.indic]) historical[row.indic] = [];
    historical[row.indic].push(row);
  }
  return historical;
}

// Rapports publiés pour un SIREN
export async function getPublishedReports(siren) {
  const result = await pool.query(
    `SELECT id, source, year, label, file_name, mime_type, size, storage, file_location, published_at
       FROM documents.all_documents
      WHERE siren = $1
      ORDER BY year DESC, published_at DESC, id`,
    [siren]
  );

  if (result.rows.length === 0) return null;

  return {
    hasPublishedDocuments: true,
    documents: result.rows.map(r => {
      // Fichiers servis par un lien signé ; les autres sont des liens externes.
      const downloadable = r.storage === "ovh" || r.storage === "guichet";
      return {
        id: r.id,
        source: r.source,
        typeLabel: r.label,
        year: r.year,
        fileName: r.file_name,
        fileSize: r.size,
        contentType: r.mime_type,
        publishedAt: r.published_at,
        downloadable,
        url: downloadable ? null : r.file_location,
      };
    }),
  };
}
