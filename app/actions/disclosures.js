'use server';

import pool from '@/config/db';
import { buildVsData } from '@/_libs/vs-data';

// undefined_table, insufficient_privilege
const DISCLOSURES_UNAVAILABLE = ['42P01', '42501'];

// Données VS publiées par une entreprise sur le guichet, la plus récente en premier.
export async function getVsPublications(siren) {
  let rows;
  try {
    ({ rows } = await pool.query(
      `SELECT
         p.publication_id AS id, p.reporting_basis, p.version,
         p.fiscal_start::text, p.fiscal_end::text,
         (p.published_at AT TIME ZONE 'Europe/Paris')::date::text AS published_on,
         max(d.referential_version) AS referential_version,
         json_agg(json_build_object(
           'code', d.code, 'dimensions', d.dimensions, 'value', d.value, 'unit', d.unit
         ) ORDER BY d.id) AS datapoints
       FROM disclosures.publications p
       JOIN disclosures.datapoints d ON d.publication_id = p.publication_id AND d.referential = 'VS'
       WHERE p.siren = $1
       GROUP BY p.publication_id
       ORDER BY p.fiscal_end DESC, p.reporting_basis DESC`,
      [siren]
    ));
  } catch (err) {
    // Schéma absent ou illisible sur cette base : la fiche s'affiche sans données VS
    if (!DISCLOSURES_UNAVAILABLE.includes(err.code)) throw err;
    console.error('VS data unavailable, returning none:', err.message);
    return [];
  }

  return rows.map((row) => ({
    id: row.id,
    reportingBasis: row.reporting_basis,
    version: row.version,
    fiscalStart: row.fiscal_start,
    fiscalEnd: row.fiscal_end,
    publishedOn: row.published_on,
    ...buildVsData(row.referential_version, row.datapoints),
  }));
}
