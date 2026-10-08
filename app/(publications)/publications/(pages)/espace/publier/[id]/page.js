import { getPublicationById } from "@/actions/publications";
import Link from "next/link";
import PublicationForm from "@/(publications)/publications/_components/forms/PublicationForm";
import PublicationsPageHeader from "@/(publications)/publications/_components/PublicationsPageHeader";

export default async function EditPublicationPage({ params }) {
  const { id } = await params;

  const publication = await getPublicationById(id);

  if (!publication || !["draft", "rejected"].includes(publication.status)) {
    return (
      <div>
        <PublicationsPageHeader
          title="Publier sur SINESE"
          description="Publiez des indicateurs et/ou un rapport de durabilité pour une entreprise."
        />
        <div className="container">
          <div className="alert alert-warning">
            <p>Publication introuvable ou non modifiable.</p>
            <Link href="/publications/espace/gestion" className="btn btn-secondary mt-2">
              Retour à mes publications
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PublicationsPageHeader
        title="Publier sur SINESE"
        description="Publiez des indicateurs et/ou un rapport de durabilité pour une entreprise."
      />
      <div className="container">
        {publication.rejection_comment && (
          <div className="alert alert-warning">
            <p className="fw-bold mb-1">Cette publication a été rejetée.</p>
            <p className="mb-1">Motif : {publication.rejection_comment}</p>
            <p className="mb-0 small">Corrigez-la puis soumettez-la à nouveau pour validation.</p>
          </div>
        )}
        <PublicationForm initialData={publication} mode="edit" />
      </div>
    </div>
  );
}
