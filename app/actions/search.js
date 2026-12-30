'use server'

import pool from '@/config/db';

// Inlined as a literal, not $1 — Postgres can't infer the type of a param
// unused by countSql (which doesn't reference this array).
const ESE_PANEL_SQL = `ARRAY['ECO','ART','SOC','IDR','GEQ','KNW','GHG','NRG','WAT','MAT','WAS','HAZ']::text[]`;

const PER_PAGE = 20;

// Not sirene.registremetiers: it also lists sirens whose only RM-coded
// establishments are closed.
// OFFSET 0 keeps it a per-row probe: inside an OR, Postgres otherwise hashes
// every active RM establishment (>1M rows) upfront — measured 115s.
const CRAFT_REGISTRY_EXISTS = `EXISTS (
  SELECT 1 FROM sirene.etablissements etabRm
  WHERE etabRm.siren = ul.siren
    AND etabRm.etatadministratifetablissement = 'A'
    AND etabRm.activiteprincipaleregistremetiersetablissement IS NOT NULL
    AND etabRm.activiteprincipaleregistremetiersetablissement <> ''
  OFFSET 0
)`;

// Une recherche lance plusieurs requêtes en parallèle : sans étiquette, un
// statement_timeout ne dit pas laquelle a sauté.
async function stagedQuery(stage, sql, params) {
  const startedAt = Date.now();
  try {
    return await pool.query(sql, params);
  } catch (error) {
    error.stage = stage;
    error.elapsedMs = Date.now() - startedAt;
    throw error;
  }
}

export async function searchLegalUnits(query = "", filters = {}, page = 1) {
  const offset = (page - 1) * PER_PAGE;

  const conditions = [
    "ul.etatadministratifunitelegale = 'A'",
    "ul.statutdiffusionunitelegale = 'O'",
    "ul.siren NOT LIKE '000000%'" // demo/test sirens
  ];
  const params = [];
  let isSirenSearch = false;

  if (query && query.trim()) {
    const raw = query.trim();
    // Normalize to match SIRENE storage format (uppercase, no accents)
    const q = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    if (/^\d+$/.test(q)) {
      // Digits only → SIREN search only, never full-text (sorting millions of
      // prefix matches by name took 20–48s).
      isSirenSearch = true;
      if (q.length > 9) {
        conditions.push('FALSE');
      } else if (q.length === 9) {
        params.push(q);
        conditions.push(`ul.siren = $${params.length}`);
      } else {
        // Prefix as bounds (SIREN = 9 digits): LIKE can't use the siren btree
        // and misestimates row counts.
        params.push(q.padEnd(9, '0'), q.padEnd(9, '9'));
        conditions.push(`ul.siren BETWEEN $${params.length - 1} AND $${params.length}`);
      }
    } else {
      params.push(q);
      conditions.push(`(
        ul.ts @@ websearch_to_tsquery('french', $${params.length})
        OR ul.ts @@ websearch_to_tsquery('simple', $${params.length})
      )`);
    }
  }

  if (filters.secteurs?.length > 0) {
    params.push(filters.secteurs);
    conditions.push(`ul.activiteprincipaleunitelegale = ANY($${params.length})`);
  }

  if (filters.trancheEffectifs) {
    const tranches = Array.isArray(filters.trancheEffectifs)
      ? filters.trancheEffectifs
      : filters.trancheEffectifs.split(',').map(s => s.trim());
    params.push(tranches);
    conditions.push(`ul.trancheeffectifsunitelegale = ANY($${params.length})`);
  }

  if (filters.economieSocialeSolidaire === true) {
    conditions.push(`ul.economiesocialesolidaireunitelegale = 'O'`);
  }

  if (filters.societeMission === true) {
    conditions.push(`ul.societemissionunitelegale = 'O'`);
  } else if (filters.societeMission === false) {
    conditions.push(`ul.societemissionunitelegale = 'N'`);
  }

  // Correlated EXISTS (not a pre-resolved siren array) so the planner probes
  // idx_etablissements_siren_siege_actif per row instead of scanning/deduping
  // the whole department upfront — that took minutes for dense ones (Paris/75,
  // ~875k establishment rows).
  if (filters.departements?.length > 0) {
    const deptConditions = filters.departements.map((dept) => {
      params.push(`${dept}%`);
      return `e2.codecommuneetablissement LIKE $${params.length}`;
    });
    conditions.push(`EXISTS (
      SELECT 1 FROM sirene.etablissements e2
      WHERE e2.siren = ul.siren
        AND e2.etablissementsiege = 'true'
        AND e2.etatadministratifetablissement = 'A'
        AND (${deptConditions.join(' OR ')})
    )`);
  }

  if (filters.empreintePubliee === true) {
    conditions.push(
      `EXISTS (SELECT 1 FROM footprints.uniteslegales f WHERE f.siren = ul.siren)`
    );
  }

  if (filters.donneesPubliees?.length > 0) {
    params.push(filters.donneesPubliees);
    conditions.push(
      `EXISTS (SELECT 1 FROM footprints.uniteslegales f WHERE f.siren = ul.siren AND f.indic = ANY($${params.length}) AND f.flag != 'd')`
    );
  }

  // Same rule as the API: craft sector (NAFA table, on the APE) or an *active*
  // establishment registered at the Répertoire des Métiers.
  if (filters.activitePrincipaleArtisanale === true) {
    conditions.push(`(
      EXISTS (SELECT 1 FROM sirene.activiteartisanale aa WHERE aa.code = ul.activiteprincipaleunitelegale)
      OR ${CRAFT_REGISTRY_EXISTS}
    )`);
  }

  if (filters.rapportPublie === true) {
    conditions.push(
      `EXISTS (SELECT 1 FROM documents.all_documents r WHERE r.siren = ul.siren)`
    );
  }

  const whereClause = conditions.join(' AND ');

  const etablissementsJoin = `
    LEFT JOIN sirene.etablissements e
      ON e.siren = ul.siren
      AND e.etablissementsiege = 'true'
      AND e.etatadministratifetablissement = 'A'
  `;

  // COUNT capped at 1001 — avoids full scan, matches "> 1000" display in UI
  const countSql = `
    SELECT COUNT(*) AS total
    FROM (
      SELECT 1
      FROM sirene.uniteslegales ul
      WHERE ${whereClause}
      LIMIT 1001
    ) sub
  `;
  const countPromise = stagedQuery("count", countSql, params);
  // Marks the rejection as handled up front so a later, unrelated throw in this
  countPromise.catch(() => {});

  // Le count est décoratif (l'UI affiche "+ de 1000" dès 1000) : il ne doit
  // ni retarder la réponse quand il est lent (combos de filtres larges, plan
  // dégénéré mesuré à 45s sur départements seuls), ni faire échouer la
  // recherche quand statement_timeout le tue. Budget une fois les résultats
  // prêts, puis fallback.
  const COUNT_BUDGET_MS = 2500;
  const COUNT_FALLBACK = 1001; // rend "+ de 1000" côté SearchControls
  const awaitCountOr = async (fallback) => {
    let timer;
    const budget = new Promise((resolve) => { timer = setTimeout(() => resolve(null), COUNT_BUDGET_MS); });
    const total = await Promise.race([
      countPromise.then((r) => parseInt(r.rows[0].total)).catch(() => null),
      budget,
    ]);
    clearTimeout(timer);
    return total ?? fallback;
  };

  // Rank companies by ESE panel status — published, then estimated, then the rest —
  // via 3 independently-paginated tiers instead of sorting the whole filtered set,
  // which would force a full materialize+sort before LIMIT/OFFSET could apply.
  const tierPublishedFrom = `
    FROM (SELECT DISTINCT siren FROM footprints.uniteslegales WHERE flag = 'p' AND indic = ANY(${ESE_PANEL_SQL})) fp
    JOIN sirene.uniteslegales ul ON ul.siren = fp.siren
    WHERE ${whereClause}
  `;
  const tierEstimatedFrom = `
    FROM (SELECT DISTINCT siren FROM footprints.uniteslegales WHERE flag = 'e' AND indic = ANY(${ESE_PANEL_SQL})) fp
    JOIN sirene.uniteslegales ul ON ul.siren = fp.siren
    WHERE ${whereClause}
      AND NOT EXISTS (SELECT 1 FROM footprints.uniteslegales f WHERE f.siren = ul.siren AND f.flag = 'p' AND f.indic = ANY(${ESE_PANEL_SQL}))
  `;
  const tierNoneFrom = `
    FROM sirene.uniteslegales ul
    WHERE ${whereClause}
      AND NOT EXISTS (SELECT 1 FROM footprints.uniteslegales f WHERE f.siren = ul.siren AND f.flag != 'd' AND f.indic = ANY(${ESE_PANEL_SQL}))
  `;

  // Bounded count — just enough to know if this tier covers the rest of the page.
  const tierCappedCount = async (fromSql, limit) => {
    const sql = `SELECT COUNT(*) AS n FROM (SELECT ul.siren ${fromSql} LIMIT ${limit}) sub`;
    return parseInt((await stagedQuery("tierCappedCount", sql, params)).rows[0].n);
  };

  // Trailing siren makes the order total — otherwise tied names shuffle
  // between calls and OFFSET pages overlap.
  const tierOrderBy = isSirenSearch
    ? 'ul.siren'
    : 'ul.denominationunitelegale ASC NULLS LAST, ul.siren';

  const sirenQueries = [];
  let cursorOffset = offset;
  let cursorLimit = PER_PAGE;

  for (const tierFrom of [tierPublishedFrom, tierEstimatedFrom, tierNoneFrom]) {
    if (cursorLimit <= 0) break;

    // Last tier gets whatever's left directly — no capped count needed
    // since there's nothing after it to reserve room for.
    const isLastTier = tierFrom === tierNoneFrom;
    const tierCount = isLastTier ? Infinity : await tierCappedCount(tierFrom, cursorOffset + cursorLimit);

    const tierRows = Math.max(0, Math.min(cursorLimit, tierCount - cursorOffset));
    if (tierRows > 0) {
      sirenQueries.push(stagedQuery(
        "tierSirens",
        `SELECT ul.siren ${tierFrom} ORDER BY ${tierOrderBy} LIMIT ${tierRows} OFFSET ${cursorOffset}`,
        params
      ));
    }

    cursorOffset = Math.max(0, cursorOffset - tierCount);
    cursorLimit -= tierRows;
  }

  const sirenResults = await Promise.all(sirenQueries);
  const sirens = sirenResults.flatMap(r => r.rows);

  if (sirens.length === 0) {
    // Aucun résultat trouvé par les tiers : si le count échoue/traîne aussi,
    // 0 est le fallback cohérent avec ce qu'on affiche.
    return { legalUnits: [], total: await awaitCountOr(0), page, perPage: PER_PAGE };
  }

  // Tier order was already decided above — this just enriches those sirens.
  const sirenList = sirens.map(s => s.siren);
  const dataSql = `
    WITH footprint_summary AS (
      SELECT
        f.siren,
        COUNT(DISTINCT f.indic) FILTER (WHERE f.flag != 'd')                    AS total_indicators,
        array_agg(DISTINCT f.indic) FILTER (
          WHERE f.flag = 'p' AND f.indic = ANY(${ESE_PANEL_SQL})
        )                                                                         AS ese_published,
        array_agg(DISTINCT f.indic) FILTER (
          WHERE f.flag = 'p' AND NOT (f.indic = ANY(${ESE_PANEL_SQL}))
        )                                                                         AS external_published,
        array_agg(DISTINCT f.indic) FILTER (WHERE f.flag = 'e')                 AS estimated
      FROM footprints.uniteslegales f
      WHERE f.siren = ANY($1)
      GROUP BY f.siren
    ),
    report_summary AS (
      SELECT DISTINCT siren FROM documents.all_documents WHERE siren = ANY($1)
    )
    SELECT
      ul.siren,
      COALESCE(
        NULLIF(TRIM(ul.denominationunitelegale), ''),
        NULLIF(TRIM(CONCAT(ul.prenom1unitelegale, ' ', ul.nomusageunitelegale)), ''),
        NULLIF(TRIM(ul.prenom1unitelegale), '')
      )                                                    AS denomination,
      ul.activiteprincipaleunitelegale                    AS "activitePrincipaleCode",
      naf.libelle                                         AS "activitePrincipaleLibelle",
      ul.trancheeffectifsunitelegale                      AS "trancheEffectifs",
      (ul.economiesocialesolidaireunitelegale = 'O')      AS "economieSocialeSolidaire",
      (ul.societemissionunitelegale = 'O')                AS "societeMission",
      cj.libelle                                          AS "categorieJuridiqueLibelle",
      e.codepostaletablissement                           AS "codeCommuneSiege",
      e.libellecommuneetablissement                       AS "communeSiege",
      COALESCE(fs.total_indicators, 0)                    AS "totalIndicators",
      COALESCE(fs.ese_published, ARRAY[]::text[])         AS "ese_published",
      COALESCE(fs.external_published, ARRAY[]::text[])    AS "external_published",
      COALESCE(fs.estimated, ARRAY[]::text[])             AS "estimated",
      (rs.siren IS NOT NULL)                              AS "hasPublishedReport"
    FROM sirene.uniteslegales ul
    ${etablissementsJoin}
    LEFT JOIN footprint_summary fs ON fs.siren = ul.siren
    LEFT JOIN report_summary rs ON rs.siren = ul.siren
    LEFT JOIN sirene.activiteprincipale_nafrev2 naf
      ON naf.code = ul.activiteprincipaleunitelegale
    LEFT JOIN sirene.categoriejuridique cj
      ON cj.code = ul.categoriejuridiqueunitelegale
    WHERE ul.siren = ANY($1)
  `;

  const dataResult = await stagedQuery("data", dataSql, [sirenList]);
  const total = await awaitCountOr(COUNT_FALLBACK);

  // Restore the tier order decided above — ANY($1) doesn't guarantee order.
  const rowBySiren = new Map(dataResult.rows.map(row => [row.siren, row]));
  const orderedRows = sirenList.map(siren => rowBySiren.get(siren)).filter(Boolean);

  const legalUnits = orderedRows.map(row => ({
    siren: row.siren,
    denomination: row.denomination,
    activitePrincipaleCode: row.activitePrincipaleCode,
    activitePrincipaleLibelle: row.activitePrincipaleLibelle,
    trancheEffectifs: row.trancheEffectifs,
    economieSocialeSolidaire: row.economieSocialeSolidaire,
    societeMission: row.societeMission,
    categorieJuridiqueLibelle: row.categorieJuridiqueLibelle,
    codeCommuneSiege: row.codeCommuneSiege,
    communeSiege: row.communeSiege,
    totalIndicators: Number(row.totalIndicators),
    publishedIndicators: {
      ese: row.ese_published || [],
      external: row.external_published || []
    },
    estimatedIndicators: row.estimated || [],
    hasPublishedReport: row.hasPublishedReport
  }));

  return {
    legalUnits,
    total,
    page,
    perPage: PER_PAGE,
  };
}
