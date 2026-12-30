"use client";

import { Tab, Tabs } from "react-bootstrap";

export default function CompanyTabs({ footprint, vsData }) {
  return (
    <Tabs defaultActiveKey="empreinte" id="company-tabs" className="company-tabs mb-4">
      <Tab eventKey="empreinte" title="Empreinte sociétale">{footprint}</Tab>
      <Tab eventKey="donnees-vs" title="Données VS">{vsData}</Tab>
    </Tabs>
  );
}
