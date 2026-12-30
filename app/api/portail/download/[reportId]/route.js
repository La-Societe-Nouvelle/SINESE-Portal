import { NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import pool from "@/config/db";
import { isRateLimited } from "@/_libs/rate-limit";
import { getReportFile, toDocumentId } from "@/_libs/report-file";

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/xml",
  "text/xml",
  "application/octet-stream",
]);

export async function GET(req, { params }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: "Trop de requêtes, réessayez dans une minute." }, { status: 429 });
  }

  const { reportId } = await params;
  if (!reportId) {
    return NextResponse.json({ error: "reportId manquant" }, { status: 400 });
  }

  let report;
  try {
    const result = await pool.query(
      `SELECT file_location, file_name, mime_type, storage
         FROM documents.all_documents
        WHERE id = $1`,
      [toDocumentId(reportId)]
    );
    report = result.rows[0];
  } catch (err) {
    console.error("Erreur DB téléchargement rapport:", err);
    return NextResponse.json({ error: "Erreur base de données" }, { status: 500 });
  }

  if (!report) {
    return NextResponse.json({ error: "Rapport non trouvé" }, { status: 404 });
  }

  try {
    const file = getReportFile(report);
    if (!file) {
      return NextResponse.json({ error: "Ce rapport n'est pas téléchargeable depuis le portail" }, { status: 400 });
    }

    // La clé d'un fichier du guichet est un numéro : son vrai nom est en base.
    const rawName = (report.storage === "guichet" ? report.file_name : file.key.split("/").pop()) || "rapport";
    const safeFileName = rawName.replace(/[^\x20-\x7E]|["\\]/g, "_");
    const encodedFileName = encodeURIComponent(rawName);
    const contentType = ALLOWED_TYPES.has(report.mime_type) ? report.mime_type : "application/octet-stream";

    const command = new GetObjectCommand({
      Bucket: file.bucket,
      Key: file.key,
      ResponseContentDisposition: `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodedFileName}`,
      ResponseContentType: contentType,
    });

    const signedUrl = await getSignedUrl(file.client, command, { expiresIn: 60 });

    return NextResponse.json({ url: signedUrl });
  } catch (err) {
    console.error("Erreur génération URL pré-signée OVH:", err);
    return NextResponse.json({ error: "Impossible de générer le lien de téléchargement" }, { status: 502 });
  }
}
