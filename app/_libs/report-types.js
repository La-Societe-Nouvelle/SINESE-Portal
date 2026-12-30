// Types affichés : colonne displayed_type de documents.all_documents (libellés : documents.types).
export const REPORT_TYPES = [
  { value: "RAPPORT_VS", label: "Rapport VS" },
  { value: "RAPPORT_ESG", label: "Rapport ESG" },
  { value: "ATTESTATION", label: "Attestation" },
  { value: "METHODOLOGIE", label: "Note méthodologique" },
  { value: "DEU", label: "Document d'enregistrement universel" },
  { value: "AUTRE", label: "Autre" },
];

// Anciens codes, encore présents dans des liens partagés (?types=VSME).
const LEGACY_REPORT_TYPES = {
  VSME: "RAPPORT_VS",
  RSE: "RAPPORT_ESG",
  ESRS: "RAPPORT_ESG",
  CSRD: "RAPPORT_ESG",
  DPEF: "RAPPORT_ESG",
};

export function normalizeReportType(type) {
  const value = String(type ?? "").trim().toUpperCase();
  return LEGACY_REPORT_TYPES[value] ?? value;
}

const REPORT_SOURCE_LABELS = {
  GUICHET: "Publié par l'entreprise",
  COLLECTE: "Collecté par La Société Nouvelle",
};

export const getReportSourceLabel = (source) => REPORT_SOURCE_LABELS[source] ?? null;
