import { useNavigate } from "react-router";

import { AcquisitionForm } from "@/components";

export const UploadPage = () => {
  const navigate = useNavigate();

  return (
    <div className="rounded-lg bg-surface p-4 sm:p-6">
      <div className="mx-auto w-full max-w-xl">
        <h1 className="mb-4 text-heading text-fg">Upload</h1>
        <AcquisitionForm
          onSuccess={() => {
            navigate("/acquisitions");
          }}
        />
      </div>
    </div>
  );
};
