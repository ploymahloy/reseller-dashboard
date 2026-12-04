import { useState, useEffect } from "react";

import { Field, FieldError, FieldLabel, Select, Textarea, Button, TextField, FieldHint } from "@/components"
import { controlClass } from "@/components/styles";
import { cx } from "@/utils";
import { request } from "@/api/request";
import type { Acquisition } from "@server/acquisition/acquisition.schema";
import type { CreateSupplierRequest, Supplier } from "@server/supplier/supplier.schema";
import type { Item } from "@server/item/item.schema";

const UploadType = {
    Acquisition: "acquisition",
    Item: "item",
    Supplier: "supplier"
} as const;

type UploadType = (typeof UploadType)[keyof typeof UploadType];

const AcquisitionForm = () => {
    const [formData, setFormData] = useState<Acquisition | null>(null); // TODO: useState<CreateAcquisitionRequest | null>
    const [suppliers, setSuppliers] = useState<string[]>([]);
    const [supplierName, setSupplierName] = useState<Supplier['name'] | ''>('');

    // Request states
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [loadError, setLoadError] = useState<Error | null>(null);
    const [submitError, setSubmitError] = useState<Error | null>(null);

    useEffect(() => {
        if (formData === null) return;

        return request<Acquisition>(`/acquisitions`, {
            method: 'POST',
            body: formData,
            setLoading: setIsSubmitting,
        }).then((result) => {
            if (!result.ok) {
                setSubmitError(result.error);
                return;
            }

            setSubmitError(null);
        });
    }, [formData]);

    useEffect(() => {
        return request<Supplier['name'][]>(`/suppliers`, { setLoading: setIsLoading }).then((result) => {
            if (!result.ok) {
                setLoadError(result.error);
                return;
            }

            setSuppliers(result.data);
            setLoadError(null);
        });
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

const formatCreateDate = (value: Date | string) => {
    const date = value instanceof Date ? value : new Date(value);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const year = String(date.getFullYear());
    return `${month}/${day}/${year}`;
};

const acquisitionOptionLabel = (acquisition: Acquisition) =>
    `${acquisition.id} (${acquisition.supplier_name} - ${formatCreateDate(acquisition.created_at)})`;

const ItemForm = () => {
    const [formData, setFormData] = useState<Partial<Item> | null>(null);
    const [acquisitions, setAcquisitions] = useState<Acquisition[]>([]);
    const [acquisitionId, setAcquisitionId] = useState('');
    const [itemCondition, setItemCondition] = useState<Item['condition'] | ''>('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<Error | null>(null);

    useEffect(() => {
        return request<Acquisition[]>(`/acquisitions`, { setLoading: setIsLoading }).then((result) => {
            if (!result.ok) {
                return;
            }

            setAcquisitions(result.data);
        });
    }, []);

    useEffect(() => {
        if (formData === null) return;

        return request<Item>(`/items`, {
            method: 'POST',
            body: formData,
            setLoading: setIsSubmitting,
        }).then((result) => {
            if (!result.ok) {
                setSubmitError(result.error);
                return;
            }

            setSubmitError(null);
        });
    }, [formData]);

    const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
        const formData = new FormData(event.currentTarget);
        const data = Object.fromEntries(formData);

        setFormData({
            acquisition_id: Number(data.acquisition_id),
            name: String(data.name),
            sku: String(data.sku),
            condition: String(data.condition) as Item['condition'],
            allocated_cost: Number(data.allocated_cost)
        });
    };

    return (
        <form onSubmit={handleSubmit}>
            <Field className="mb-2">
                <Select
                    label="Acquisition ID"
                    name="acquisition_id"
                    required
                    value={acquisitionId}
                    onChange={(event) => setAcquisitionId(event.target.value)}
                >
                    <option value="" disabled>Select</option>
                    {acquisitions.length > 0
                        ? acquisitions.map((acquisition) => (
                            <option key={acquisition.id} value={acquisition.id}>
                                {acquisitionOptionLabel(acquisition)}
                            </option>
                        ))
                        : <option value="" disabled>No acquisitions found</option>}
                </Select>
            </Field>
            <Field className="mb-2">
                <TextField label="Item name" name="name" required />
            </Field>
            <Field className="mb-2">
                <TextField label="SKU" name="sku" required />
            </Field>
            <Field className="mb-2">
                <Select label="Condition" name="condition" value={itemCondition} onChange={(event) => setItemCondition(event.target.value as Item['condition'])} required>
                    <option value="" disabled>Select</option>
                    <option value="new">New</option>
                    <option value="like_new">Like New</option>
                    <option value="refurbished">Refurbished</option>
                    <option value="used_good">Used - Good</option>
                    <option value="used_fair">Used - Fair</option>
                    <option value="salvage">Salvage</option>
                </Select>
            </Field>
            <Field className="mb-2">
                <TextField label="Allocated cost" name="allocated_cost" required />
            </Field>
            {submitError && <FieldError className="mb-2">{submitError.message}</FieldError>}
            <Button type="submit" className="w-full">
                {isLoading || isSubmitting ? <div className="spinner" /> : 'Upload'}
            </Button>
        </form>
    );
};

const SupplierForm = () => {
    const [formData, setFormData] = useState<CreateSupplierRequest | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<Error | null>(null);

    useEffect(() => {
        if (formData === null) return;

        return request<Supplier>(`/suppliers`, {
            method: 'POST',
            body: formData,
            setLoading: setIsSubmitting,
        }).then((result) => {
            if (!result.ok) {
                setSubmitError(result.error.message === 'HTTP 409'
                    ? new Error('Supplier already exists.')
                    : result.error);
                return;
            }

            setSubmitError(null);
        });
    }, [formData]);

    const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
        const data = new FormData(event.currentTarget);
        const name = String(data.get('supplier_name') ?? '').trim();
        setFormData({ name });
    };

    return (
        <form onSubmit={handleSubmit}>
            <Field className="mb-2">
                <TextField label="Supplier name" name="supplier_name" required />
                <FieldHint>Double-check spelling! This is the name of the supplier that will be used to upload the items.</FieldHint>
            </Field>
            {submitError && <FieldError className="mb-2">{submitError.message}</FieldError>}
            <Button type="submit" className="w-full">
                {isSubmitting ? <div className="spinner" /> : 'Upload'}
            </Button>
        </form>
    );
};

export const UploadForm = ({ open }: { open: boolean }) => {
    const [uploadType, setUploadType] = useState<UploadType | ''>('');

    useEffect(() => {
        if (!open) setUploadType('');
    }, [open]);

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
                    <option value={UploadType.Item}>Item</option>
                    <option value={UploadType.Supplier}>Supplier</option>
                </Select>
            )}
            {uploadType === UploadType.Acquisition && <AcquisitionForm />}
            {uploadType === UploadType.Item && <ItemForm />}
            {uploadType === UploadType.Supplier && <SupplierForm />}
        </>
    );
};