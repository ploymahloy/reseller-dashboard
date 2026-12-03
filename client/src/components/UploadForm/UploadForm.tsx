import { useState, useEffect } from "react";

import { Field, FieldLabel, Select, Textarea, TextField, Button, Radio } from "@/components"
import { controlClass } from "@/components/styles";
import { cx } from "@/utils";
import { request } from "@/api/request";
import type { Acquisition } from "@server/acquisition/acquisition.schema";

const UploadType = {
    Acquisition: "acquisition"
} as const;

type UploadType = (typeof UploadType)[keyof typeof UploadType];

const AcquisitionForm = () => {
    const [formData, setFormData] = useState<Acquisition | null>(null);

    // Request states
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        setIsLoading(true);

        request<Acquisition>(`/acquisitions`, {
            method: 'POST',
            body: formData as Acquisition,
            signal: controller.signal
        })
            .then((result) => {
                if (!result.ok && "aborted" in result) {
                    setIsLoading(false);
                    return;
                }

                if (!result.ok) {
                    setError(result.error);
                    setIsLoading(false);
                    return;
                }
            });

        setIsLoading(false);
        return () => controller.abort();
    }, [formData]);

    const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
        const formData = new FormData(e.currentTarget);
        const data = Object.fromEntries(formData);
        const typedData = {
            ...data,
            purchase_price: parseFloat(data.purchase_price as string),
            freight_cost: parseFloat(data.freight_cost as string),
        }

        setFormData(typedData as Acquisition);
    };

    return (
        <form onSubmit={handleSubmit}>
            <Field className="mb-2">
                <TextField label="Supplier name" name="supplier_name" required />
            </Field>
            <Field className="mb-2">
                <FieldLabel required>Purchase date</FieldLabel>
                <input type="date" name="purchase_date" required className={cx(controlClass, 'h-9 px-3')} />
            </Field>
            <div className="sm:grid sm:grid-cols-2 sm:gap-2">
                <Field className="mb-2">
                    <FieldLabel required>Purchase price</FieldLabel>
                    <input
                        type="text"
                        pattern="^\d*(\.\d{0,2})?$"
                        placeholder="0.00"
                        autoComplete="off"
                        required
                        className={cx(controlClass, 'h-9 px-3')}
                        inputMode="decimal"
                        name="purchase_price"
                    />
                </Field>
                <Field className="mb-2">
                    <FieldLabel required>Freight cost</FieldLabel>
                    <input
                        type="text"
                        pattern="^\d*(\.\d{0,2})?$"
                        placeholder="0.00"
                        autoComplete="off"
                        required
                        className={cx(controlClass, 'h-9 px-3')}
                        inputMode="decimal"
                        name="freight_cost"
                    />
                </Field>
            </div>
            <Field className="mb-2">
                <Textarea label="Notes" name="notes" />
            </Field>
            <Button type="submit" className="w-full">{isLoading ? <div className="spinner" /> : 'Upload'}</Button>
        </form >
    );
};

export const UploadForm = () => {
    const [uploadType, setUploadType] = useState<UploadType | ''>('');
    return (
        <>
            {uploadType === '' && (
                <Select
                    label="Select upload type"
                    value={uploadType}
                    onChange={(event) => setUploadType(event.target.value as UploadType)}
                >
                    <option value="" disabled>Select</option>
                    <option value={UploadType.Acquisition}>Acquisition</option>
                </Select>
            )}
            {uploadType === UploadType.Acquisition && <AcquisitionForm />}
        </>
    );
};