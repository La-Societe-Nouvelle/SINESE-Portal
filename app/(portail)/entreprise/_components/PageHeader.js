"use client";

import { Badge, Row, Col, Alert } from "react-bootstrap";
import { Building, MapPin, Users, Heart, Star, AlertTriangle, CheckCircle2, IdCard } from "lucide-react";

// Un engagement est une promesse d'agir, pas un résultat vérifié : le type est toujours affiché.
const LABEL_TYPES = {
  label: "Label",
  certification: "Certification",
  engagement: "Engagement",
  statut: "Statut",
};

// AAAA-MM-JJ → JJ/MM/AAAA
const formatDate = (date) => date.split("-").reverse().join("/");

export default function PageHeader({ legalUnit, labels = [] }) {

  const companyName = legalUnit.statutdiffusion ? legalUnit.denomination : null
  const siren = legalUnit.siren
  return (
    <div className="page-header compact py-4 mb-4">
      <div className="container">
        {/* Titre principal */}
        <div className="d-flex align-items-center mb-4">
            <h2 className="mb-1">
              {companyName || `Entreprise ${siren}`}
            </h2>
        </div>

        {legalUnit && (
          <div className="company-info-section">
            {/* Alertes */}
            {!legalUnit.statutdiffusion && (
              <Alert variant="warning" className="py-2 mb-3">
                <AlertTriangle size={16} className="me-2" />
                <small>Diffusion partielle - Informations limitées</small>
              </Alert>
            )}

            {/* Informations détaillées */}
            <Row className="g-4">
              <Col lg={8}>
                <div className="company-details">
                  <Row className="g-3">
                    <Col md={4}>
                      <div className="detail-group">
                        <div className="d-flex align-items-center mb-1">
                          <IdCard size={16} className=" me-2" />
                          <small >SIREN</small>
                        </div>
                        <div className="fw-medium">{legalUnit.siren}</div>
                      </div>
                    </Col>

                    <Col md={4}>
                      <div className="detail-group">
                        <div className="d-flex align-items-center mb-1">
                          <MapPin size={16} className=" me-2" />
                          <small >Siège</small>
                        </div>
                        <div className="fw-medium">
                          {legalUnit.statutdiffusion
                            ? `${legalUnit.codeCommuneSiege} ${legalUnit.communeSiege}`
                            : legalUnit.communeSiege}
                        </div>
                      </div>
                    </Col>

                    <Col md={4}>
                      <div className="detail-group">
                        <div className="d-flex align-items-center mb-1">
                          <Users size={16} className=" me-2" />
                          <small >Activité</small>
                        </div>
                        <div className="fw-medium small">
                          {legalUnit.activitePrincipaleLibelle}
                        </div>
                        <small className="badge bg-light-blue border mt-1">
                          NAF {legalUnit.activitePrincipaleCode}
                        </small>
                      </div>
                    </Col>
                  </Row>
                </div>
              </Col>

              {/* Badges statuts spéciaux */}
              {(legalUnit.societeMission || legalUnit.economieSocialeSolidaire || legalUnit.hasCraftedActivities) && (
                <Col lg={4}>
                  <div className="company-badges">
                    <small className=" d-block mb-2">Statuts particuliers:</small>
                    <div className="d-flex flex-wrap gap-2">
                      {legalUnit.societeMission && (
                        <Badge className="d-flex align-items-center" style={{ backgroundColor: '#6f42c1', color: 'white' }}>
                          <Star size={12} className="me-1" />
                          Société à mission
                        </Badge>
                      )}
                      {legalUnit.economieSocialeSolidaire && (
                        <Badge className="d-flex align-items-center" style={{ backgroundColor: '#198754', color: 'white' }}>
                          <Heart size={12} className="me-1" />
                          ESS
                        </Badge>
                      )}
                      {legalUnit.hasCraftedActivities && (
                        <Badge bg="info" className="d-flex align-items-center">
                          <CheckCircle2 size={12} className="me-1" />
                          {legalUnit.hasPartialCraftedActivities ? "Artisan (partiel)" : "Artisan"}
                        </Badge>
                      )}
                    </div>
                  </div>
                </Col>
              )}
            </Row>

            {labels.length > 0 && (
              <div className="mt-4">
                <small className="d-block mb-2">Labels et engagements :</small>
                <ul className="list-unstyled d-flex flex-wrap gap-2 mb-0">
                  {labels.map((label) => (
                    <li key={label.code} className="bg-white text-dark border rounded px-2 py-1 small">
                      <span className="text-muted">{LABEL_TYPES[label.type] ?? "Label"} : </span>
                      {label.sourceUrl ? (
                        <a href={label.sourceUrl} target="_blank" rel="noopener noreferrer" className="fw-medium">
                          {label.libelle}
                        </a>
                      ) : (
                        <span className="fw-medium">{label.libelle}</span>
                      )}
                      {label.dateFin && (
                        <span className="text-muted"> · jusqu&apos;au {formatDate(label.dateFin)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}