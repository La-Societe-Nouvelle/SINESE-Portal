import { S3Client } from "@aws-sdk/client-s3";
import { getS3Client } from "@/_libs/ovh-client";
import { extractS3Key } from "@/_libs/s3-key";

let guichetClient = null;

// Bucket du guichet de publication : clé en lecture seule, limitée aux fichiers publiés (public/).
function getGuichetClient() {
  const { GUICHET_S3_ENDPOINT, GUICHET_S3_REGION, GUICHET_S3_ACCESS_KEY_ID, GUICHET_S3_SECRET_ACCESS_KEY } = process.env;
  if (!GUICHET_S3_ENDPOINT || !GUICHET_S3_REGION || !GUICHET_S3_ACCESS_KEY_ID || !GUICHET_S3_SECRET_ACCESS_KEY) {
    throw new Error("Accès au bucket du guichet non configuré (variables GUICHET_S3_*)");
  }
  guichetClient ??= new S3Client({
    region: GUICHET_S3_REGION,
    endpoint: GUICHET_S3_ENDPOINT,
    credentials: { accessKeyId: GUICHET_S3_ACCESS_KEY_ID, secretAccessKey: GUICHET_S3_SECRET_ACCESS_KEY },
    forcePathStyle: true,
  });
  return guichetClient;
}

// Les anciens identifiants numériques désignent des rapports collectés.
export function toDocumentId(id) {
  return /^\d+$/.test(id) ? `COLLECTE-${id}` : id;
}

/**
 * Emplacement S3 d'un document de documents.all_documents.
 * null si le fichier n'est pas dans un de nos buckets (lien externe) ou si sa clé est illisible.
 */
export function getReportFile({ storage, file_location: location }) {
  if (!location) return null;
  if (storage === "guichet") {
    if (!location.startsWith("public/")) return null;
    if (!process.env.GUICHET_S3_BUCKET) throw new Error("Variable GUICHET_S3_BUCKET manquante");
    return { client: getGuichetClient(), bucket: process.env.GUICHET_S3_BUCKET, key: location };
  }
  if (storage === "ovh") {
    const bucket = process.env.OVH_BUCKET_NAME || "metriz-files-storage";
    const key = extractS3Key(location, bucket);
    return key ? { client: getS3Client(), bucket, key } : null;
  }
  return null;
}
