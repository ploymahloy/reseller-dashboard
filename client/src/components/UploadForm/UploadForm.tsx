import { useState, useEffect } from "react";

import { Field, FieldError, FieldLabel, Select, Textarea, Button } from "@/components"
import { controlClass } from "@/components/styles";
import { cx } from "@/utils";
import { request } from "@/api/request";
import type { Acquisition } from "@server/acquisition/acquisition.schema";
import type { Supplier } from "@server/supplier/supplier.schema";

const UploadType = {
    Acquisition: "acquisition"
} as const;

type UploadType = (typeof UploadType)[keyof typeof UploadType];

const AcquisitionForm = () => {
    const [formData, setFormData] = useState<Acquisition | null>(null);
    const [suppliers, setSuppliers] = useState<string[]>([]);
    const [supplierName, setSupplierName] = useState<Supplier['name'] | ''>('');

    // Request states
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [loadError, setLoadError] = useState<Error | null>(null);
    const [submitError, setSubmitError] = useState<Error | null>(null);

    useEffect(() => {
        if (formData === null) return;

        const controller = new AbortController();
        let ignore = false;
        setIsSubmitting(true);

        request<Acquisition>(`/acquisitions`, {
            method: 'POST',
            body: formData,
            signal: controller.signal
        })
            .then((result) => {
                if (ignore || (!result.ok && "aborted" in result)) return;

                if (!result.ok) {
                    setSubmitError(result.error);
                    setIsSubmitting(false);
                    return;
                }

                setSubmitError(null);
                setIsSubmitting(false);
            });

        return () => {
            ignore = true;
            controller.abort();
        };
    }, [formData]);

    useEffect(() => {
        const controller = new AbortController();
        let ignore = false;
        setIsLoading(true);

        request<Supplier['name'][]>(`/suppliers`, { signal: controller.signal })
            .then((result) => {
                if (ignore || (!result.ok && "aborted" in result)) return;

                if (!result.ok) {
                    setLoadError(result.error);
                    setIsLoading(false);
                    return;
                }

                setSuppliers(result.data);
                setLoadError(null);
                setIsLoading(false);
            });

        return () => {
            ignore = true;
            controller.abort();
        };
    }, []);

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
                <Select
                    label="Supplier name"
                    name="supplier_name"
                    required
                    value={supplierName}
                    onChange={(event) => setSupplierName(event.target.value as Supplier['name'])}
                >
                    <option value="" disabled>Select</option>
                    {suppliers.length > 0
                        ? suppliers.map((supplier) => (
                            <option key={supplier} value={supplier}>{supplier}</option>
                        ))
                        : <option value="" disabled>No suppliers found</option>}
                </Select>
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
            {loadError && <FieldError className="mb-2">{loadError.message}</FieldError>}
            {submitError && <FieldError className="mb-2">{submitError.message}</FieldError>}
            <Button type="submit" className="w-full">
                {isLoading || isSubmitting
                    ? <div className="spinner" />
                    : supplierName === ''
                        ? 'Select supplier'
                        : 'Upload'}
            </Button>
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