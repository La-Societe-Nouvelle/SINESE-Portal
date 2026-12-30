"use client";

import { useState } from "react";
import { Card, Form } from "react-bootstrap";

const BASIS_LABELS = { INDIVIDUEL: "individuel", CONSOLIDE: "consolidé" };

// AAAA-MM-JJ → JJ/MM/AAAA
const formatDate = (date) => date.split("-").reverse().join("/");

const periodLabel = ({ fiscalStart, fiscalEnd, reportingBasis }) =>
  `Du ${formatDate(fiscalStart)} au ${formatDate(fiscalEnd)}, périmètre ${BASIS_LABELS[reportingBasis]}`;

function DataTable({ columns, rows, caption }) {
  return (
    <div className="table-responsive">
      <table className="table vs-data-table">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(([header, ...cells]) => (
            <tr key={header}>
              <th scope="row">{header}</th>
              {cells.map((cell, index) => <td key={columns[index + 1]}>{cell ?? "—"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ section, open }) {
  return (
    <details className="vs-data-section" open={open}>
      <summary>
        {section.code && <span className="vs-data-code">{section.code}</span>}
        <span>{section.title}</span>
      </summary>
      <div className="vs-data-section-body">
        {section.items.length > 0 && (
          <dl className="vs-data-list">
            {section.items.map((item, index) => (
              <div key={index} className={item.isText ? "vs-data-item vs-data-item-text" : "vs-data-item"}>
                <dt>
                  {item.label}
                  {item.context && <span className="vs-data-context">{item.context}</span>}
                </dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {section.tables.map((table, index) => (
          <DataTable key={index} caption={section.title} {...table} />
        ))}
      </div>
    </details>
  );
}

/** Données publiées selon la norme VS : choix de l'exercice, résumé, puis détail par thème. */
export default function VsDataSection({ publications }) {
  const [selectedId, setSelectedId] = useState(publications[0].id);
  const publication = publications.find(({ id }) => id === selectedId) ?? publications[0];

  return (
    <Card className="vs-data mb-5">
      <Card.Header className="py-3 border-bottom">
        <h3 className="mb-1">Données VS</h3>
        <p className="text-muted mb-0">
          Données déclarées par l&apos;entreprise selon la norme européenne volontaire de durabilité (VS).
          Publiées le {formatDate(publication.publishedOn)}
          {publication.version > 1 && `, version ${publication.version} après rectification`}.
        </p>
      </Card.Header>

      <Card.Body className="p-4">
        {publications.length > 1 ? (
          <Form.Group controlId="vs-publication" className="mb-4">
            <Form.Label>Exercice</Form.Label>
            <Form.Select value={publication.id} onChange={(event) => setSelectedId(event.target.value)}>
              {publications.map((p) => <option key={p.id} value={p.id}>{periodLabel(p)}</option>)}
            </Form.Select>
          </Form.Group>
        ) : (
          <p className="mb-4">Exercice : {periodLabel(publication).replace(/^D/, "d")}</p>
        )}

        {publication.keyFigures.length > 0 && (
          <dl className="vs-data-figures">
            {publication.keyFigures.map((figure) => (
              <div key={figure.label}>
                <dt>{figure.label}</dt>
                <dd>{figure.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {/* key : rouvre les sections par défaut au changement d'exercice */}
        <div key={publication.id}>
          {publication.themes.map((theme) => (
            <section key={theme.key} className="mb-4" aria-labelledby={`vs-${theme.key}`}>
              <h4 id={`vs-${theme.key}`}>{theme.title}</h4>
              {theme.sections.map((section, index) => (
                <Section key={`${section.code}-${section.title}`} section={section} open={index === 0} />
              ))}
            </section>
          ))}
        </div>

        {publication.omitted.length > 0 && (
          <section aria-labelledby="vs-omitted">
            <h4 id="vs-omitted">Rubriques non communiquées</h4>
            <p className="text-muted">L&apos;entreprise déclare avoir omis ces rubriques de la norme.</p>
            <ul>
              {publication.omitted.map((label) => <li key={label}>{label}</li>)}
            </ul>
          </section>
        )}
      </Card.Body>
    </Card>
  );
}
