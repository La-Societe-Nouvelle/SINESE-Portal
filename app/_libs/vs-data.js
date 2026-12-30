// Mise en forme des données VS (disclosures.datapoints) pour la fiche entreprise.
// vs-2.0.1.json : libellés et sections de la taxonomie EFRAG, tirés du référentiel du guichet
// (sinese-procedures, referentials/generated/vs-2.0.1.json).
import vs201 from "./vs-2.0.1.json";

const REFERENTIALS = { "2.0.1": vs201 };

const THEMES = [
  { key: "general", title: "Général", pattern: /^general/i },
  { key: "environment", title: "Environnement", pattern: /^envir/i },
  { key: "social", title: "Social", pattern: /^social/i },
  { key: "governance", title: "Gouvernance", pattern: /^governance/i },
];

// Libellés français absents de la taxonomie
const MISSING_FRENCH_LABELS = {
  NitrogenOxidesNOxNO2Member: "Oxydes d’azote (NOx/NO2)",
  ATransitionPlanHasAlreadyBeenAdoptedMember: "Un plan de transition a déjà été adopté",
  AdoptionOfATransitionPlanIsPlannedInTheFutureMember: "L’adoption d’un plan de transition est prévue",
  ATransitionPlanIsNotInPlaceAndItIsNotPlannedToBeAdoptedMember:
    "Aucun plan de transition n’est en place ni prévu",
};

const UNIT_LABELS = {
  EUR: "€", MWH: "MWh", KWH: "kWh", GJ: "GJ", KG: "kg", T: "t", M3: "m³", L: "L",
  TCO2E: "tCO2e", PERCENT: "%", PURE: "",
};

const OMITTED = "ListOfOmittedDisclosures";
const SCOPES_AXIS = "ReportingScopesAxis";
const ENERGY_AXIS = "BreakdownOfEnergyConsumptionAxis";

// Axes à quelques valeurs fixes : une colonne par valeur, une ligne par donnée.
// Pour les autres axes (sites, déchets, pays…), c'est l'inverse.
const COLUMN_AXES = {
  [ENERGY_AXIS]: ["RenewableEnergyMember", "NonRenewableEnergyMember"],
  [SCOPES_AXIS]: ["BaselineYearMember", "TargetYearMember"],
};

// Chiffres du résumé, affichés s'ils sont publiés
const KEY_FIGURES = [
  ["NumberOfEmployees", "Salariés"],
  ["Turnover", "Chiffre d’affaires"],
  ["TotalEnergyConsumption", "Consommation d’énergie"],
  ["TotalGrossLocationBasedScope1AndScope2GHGEmissions", "Émissions de GES, scopes 1 et 2"],
  ["TotalWaterConsumption", "Consommation d’eau"],
  ["TotalWasteGeneratedMass", "Déchets produits"],
];

const numberFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 20 });
const countryNames = new Intl.DisplayNames("fr", { type: "region" });

const formatDate = (date) => date.split("-").reverse().join("/");

// 12 chiffres significatifs : retire les résidus de calcul des fichiers (1,2000000000000002)
const formatNumber = (value) => numberFormat.format(Number(value.toPrecision(12)));

function countryName(code) {
  return /^[A-Z]{2}$/.test(code) ? countryNames.of(code) : code;
}

function createLabels(referential) {
  const labelOf = (code) => MISSING_FRENCH_LABELS[code] ?? referential.datapoints[code]?.label ?? code;

  const memberLabel = (axis, member) => {
    if (axis === "CountryOfEmploymentContractAxis") return countryName(member);
    // Valeur libre, saisie par l'entreprise : jamais traduite
    return axis.endsWith("TypedAxis") ? member : labelOf(member);
  };

  const enumerationLabel = (code, member) => {
    if (code.startsWith("CountryOf")) return countryName(member);
    if (code === "NaceSectorClassificationCodes") return member.replace(/^NACE_/, "");
    return labelOf(member);
  };

  return { labelOf, memberLabel, enumerationLabel };
}

function formatValue(datapoint, type, { enumerationLabel }) {
  const { code, value, unit } = datapoint;
  if (type === "ENUMERATION" || type === "ENUMERATION_SET") {
    return [value].flat().map((member) => enumerationLabel(code, String(member))).join(", ");
  }
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  if (typeof value === "number") {
    if (type === "YEAR") return String(value);
    const unitLabel = UNIT_LABELS[unit] ?? unit;
    return unitLabel ? `${formatNumber(value)} ${unitLabel}` : formatNumber(value);
  }
  if (Array.isArray(value)) return value.join(", ");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : String(value);
}

/** « B3 - Environnement - Prélèvements d'eau » : code de la norme et titre, sans le thème. */
function describeSection({ labelFr, labelEn }) {
  const [, code, rest] = /^(?:([BC]\d+) - )?(.*)$/.exec(labelEn);
  const theme = THEMES.find(({ pattern }) => pattern.test(rest)) ?? THEMES[0];
  const title = (labelFr ?? "Autres informations générales")
    .replace(/^(?:[BC]\d+ - )+/, "")
    .replace(/^(?:Informations générales|Environnement|Social|Gouvernance) - /, "");
  return { code: code ?? null, theme: theme.key, title };
}

function buildTable(axis, datapoints, totals, labels, format) {
  const codes = [...new Set(datapoints.map((d) => d.code))];
  const members = [...new Set(datapoints.map((d) => d.dimensions[axis]))];
  const cell = (code, member) => {
    const datapoint = datapoints.find((d) => d.code === code && d.dimensions[axis] === member);
    return datapoint ? format(datapoint) : null;
  };

  if (COLUMN_AXES[axis]) {
    const order = COLUMN_AXES[axis];
    const rank = (member) => (order.includes(member) ? order.indexOf(member) : order.length);
    members.sort((a, b) => rank(a) - rank(b));
    const hasTotals = totals.length > 0;
    return {
      columns: ["Donnée", ...members.map((m) => labels.memberLabel(axis, m)), ...(hasTotals ? ["Total"] : [])],
      rows: codes.map((code) => {
        const total = totals.find((d) => d.code === code);
        return [
          labels.labelOf(code),
          ...members.map((member) => cell(code, member)),
          ...(hasTotals ? [total ? format(total) : null] : []),
        ];
      }),
    };
  }

  return {
    columns: [labels.labelOf(axis), ...codes.map(labels.labelOf)],
    rows: members.map((member) => [labels.memberLabel(axis, member), ...codes.map((code) => cell(code, member))]),
  };
}

function buildSection(section, datapoints, labels, format) {
  const position = (d) => section.codes.indexOf(d.code);
  const sorted = [...datapoints].sort((a, b) => position(a) - position(b));
  const axesOf = (d) => Object.keys(d.dimensions);

  const byAxis = new Map();
  for (const datapoint of sorted) {
    const axes = axesOf(datapoint);
    if (axes.length === 1) byAxis.set(axes[0], [...(byAxis.get(axes[0]) ?? []), datapoint]);
  }

  // Une donnée ventilée par énergie peut aussi avoir un total, sans dimension : il va dans le tableau.
  const energyCodes = new Set((byAxis.get(ENERGY_AXIS) ?? []).map((d) => d.code));
  const isTotal = (d) => axesOf(d).length === 0 && energyCodes.has(d.code);

  return {
    ...describeSection(section),
    items: sorted
      .filter((d) => axesOf(d).length !== 1 && !isTotal(d))
      .map((d) => ({
        label: labels.labelOf(d.code),
        context: axesOf(d)
          .map((axis) => `${labels.labelOf(axis)} : ${labels.memberLabel(axis, d.dimensions[axis])}`)
          .join(", "),
        value: format(d),
        isText: typeof d.value === "string" && d.value.length > 80,
      })),
    tables: [...byAxis].map(([axis, group]) =>
      buildTable(axis, group, axis === ENERGY_AXIS ? sorted.filter(isTotal) : [], labels, format)
    ),
  };
}

/**
 * Données VS d'une publication, prêtes à afficher : résumé, thèmes et leurs sections renseignées,
 * rubriques que l'entreprise déclare omettre.
 */
export function buildVsData(version, datapoints) {
  const referential = REFERENTIALS[version] ?? vs201;
  const labels = createLabels(referential);
  const format = (d) => formatValue(d, referential.datapoints[d.code]?.type, labels);

  // Les émissions de GES sont dans deux sections : B3 pour l'exercice, C3 pour les années de
  // référence et cible (axe des périmètres de reporting).
  const sectionOf = (d) => {
    const matches = referential.sections.filter((section) => section.codes.includes(d.code));
    return SCOPES_AXIS in d.dimensions ? matches.at(-1) : matches[0];
  };

  const bySection = new Map(referential.sections.map((section) => [section, []]));
  const unclassified = [];
  for (const datapoint of datapoints) {
    if (datapoint.code === OMITTED) continue;
    (bySection.get(sectionOf(datapoint)) ?? unclassified).push(datapoint);
  }
  // Code inconnu de la taxonomie embarquée (nouvelle version) : affiché quand même
  if (unclassified.length > 0) {
    const codes = [...new Set(unclassified.map((d) => d.code))];
    bySection.set({ labelFr: "Autres données", labelEn: "General information", codes }, unclassified);
  }

  const sections = [...bySection]
    .filter(([, group]) => group.length > 0)
    .map(([section, group]) => buildSection(section, group, labels, format));

  const omitted = datapoints.find((d) => d.code === OMITTED);

  return {
    keyFigures: KEY_FIGURES.flatMap(([code, label]) => {
      const datapoint = datapoints.find((d) => d.code === code && Object.keys(d.dimensions).length === 0);
      return datapoint ? [{ label, value: format(datapoint) }] : [];
    }),
    themes: THEMES.map(({ key, title }) => ({
      key,
      title,
      sections: sections.filter((section) => section.theme === key),
    })).filter((theme) => theme.sections.length > 0),
    omitted: omitted
      ? [omitted.value].flat().map(labels.labelOf).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }))
      : [],
  };
}
