import { useState, useEffect, useId, useRef } from "react";

import { Checkbox, Field, FieldError, FieldLabel, Select, Textarea, Button, TextField, FieldHint, Icon, PlusIcon, CloseIcon, useToast } from "@/components"
import { controlClass } from "@/components/styles";
import { cx } from "@/utils";
import { request } from "@/api/request";
import type { Acquisition, AcquisitionPage, CreateAcquisitionRequest } from "@server/acquisition/acquisition.schema";
import type { CreateSupplierRequest, Supplier } from "@server/supplier/supplier.schema";
import { allocateAcquisitionCosts, AllocationError } from "@server/item/allocate";
import { ItemCondition, ItemConditionLabel, MAX_ITEMS_PER_ACQUISITION, type Item } from "@server/item/item.schema";
import { formatCost } from "@server/shared/utils";

const MONEY = /^\d+(\.\d{0,2})?$/;

const readMoney = (value: string) => (MONEY.test(value) ? Number(value) : undefined);

const readLineCost = (value: string) => {
    if (value === '') return undefined;
    return MONEY.test(value) ? Number(value) : null;
};

const explicitSplitHint = (quantity: number, totalCents: number) => {
    if (quantity < 2) return undefined;

    const each = formatCost(Math.floor(totalCents / quantity) / 100);
    const remainder = totalCents % quantity;
    return remainder === 0
        ? `${quantity} items at ${each} each`
        : `${quantity} items at ${each} each, plus 1 cent on the first ${remainder}`;
};

const blankShareHint = (quantity: number, totalCents: number) => {
    const split = explicitSplitHint(quantity, totalCents);
    return split === undefined
        ? `Share of the remainder: ${formatCost(totalCents / 100)}`
        : `Share of the remainder: ${split}`;
};

const UploadType = {
    Acquisition: "acquisition",
    Item: "item",
    Supplier: "supplier"
} as const;

type UploadType = (typeof UploadType)[keyof typeof UploadType];

type AcquisitionPayload = Omit<CreateAcquisitionRequest, 'purchase_date'> & { purchase_date: string };

type ItemLineDraft = {
    key: number;
    name: string;
    sku: string;
    condition: Item['condition'] | '';
    quantity: string;
    allocated_cost: string;
};

const emptyItemLine = (key: number): ItemLineDraft => ({
    key,
    name: '',
    sku: '',
    condition: '',
    quantity: '1',
    allocated_cost: '',
});

const lineQuantity = (line: ItemLineDraft) => {
    const quantity = Number(line.quantity);
    return Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
};

const ItemLineRow = ({
    line,
    index,
    costHint,
    onChange,
    onRemove,
}: {
    line: ItemLineDraft;
    index: number;
    costHint?: string;
    onChange: (patch: Partial<ItemLineDraft>) => void;
    onRemove: () => void;
}) => (
    <div className="mb-2 rounded-md border border-border p-3">
        <div className="mb-2 flex items-center justify-between">
            <span className="text-label text-fg">Item {index + 1}</span>
            <Button variant="ghost" aria-label={`Remove item ${index + 1}`} onClick={onRemove}>
                <Icon size="sm"><CloseIcon /></Icon>
            </Button>
        </div>
        <Field className="mb-2">
            <TextField label="Item name" required value={line.name} onChange={(event) => onChange({ name: event.target.value })} />
        </Field>
        <Field className="mb-2">
            <TextField label="SKU" required value={line.sku} onChange={(event) => onChange({ sku: event.target.value })} />
        </Field>
        <Field className="mb-2">
            <Select
                label="Condition"
                required
                value={line.condition}
                onChange={(event) => onChange({ condition: event.target.value as Item['condition'] })}
            >
                <option value="" disabled>Select</option>
                {ItemCondition.options.map((condition) => (
                    <option key={condition} value={condition}>{ItemConditionLabel[condition]}</option>
                ))}
            </Select>
        </Field>
        <div className="sm:grid sm:grid-cols-2 sm:gap-2">
            <Field className="mb-2">
                <TextField
                    label="Quantity"
                    required
                    inputMode="numeric"
                    pattern="^[1-9]\d*$"
                    autoComplete="off"
                    value={line.quantity}
                    onChange={(event) => onChange({ quantity: event.target.value })}
                />
            </Field>
            <Field className="mb-2">
                <TextField
                    label="Line total"
                    inputMode="decimal"
                    pattern="^\d+(\.\d{0,2})?$"
                    placeholder="Auto"
                    autoComplete="off"
                    value={line.allocated_cost}
                    onChange={(event) => onChange({ allocated_cost: event.target.value })}
                    hint={costHint}
                />
            </Field>
        </div>
    </div>
);

const AcquisitionForm = ({ onSuccess }: { onSuccess: () => void }) => {
    const { showToast } = useToast();
    const [formData, setFormData] = useState<AcquisitionPayload | null>(null);
    const [itemLines, setItemLines] = useState<ItemLineDraft[]>([]);
    const [purchasePrice, setPurchasePrice] = useState('');
    const [freightCost, setFreightCost] = useState('');
    const nextLineKey = useRef(0);
    const [suppliers, setSuppliers] = useState<string[]>([]);
    const [supplierName, setSupplierName] = useState<Supplier['name'] | ''>('');
    const [showManifest, setShowManifest] = useState(false);

    // Request states
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [loadError, setLoadError] = useState<Error | null>(null);
    const [submitError, setSubmitError] = useState<Error | null>(null);
    const purchaseDateId = useId();
    const purchasePriceId = useId();
    const freightCostId = useId();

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
            showToast({
                variant: 'success',
                title: 'Acquisition uploaded',
                body: `Acquisition #${result.data.id} from ${result.data.supplier_name} saved.`,
            });
            onSuccess();
        });
    }, [formData, onSuccess, showToast]);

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

    const totalItems = itemLines.reduce((total, line) => total + lineQuantity(line), 0);
    const tooManyItems = totalItems > MAX_ITEMS_PER_ACQUISITION;
    const purchase = readMoney(purchasePrice);
    const freight = readMoney(freightCost);
    const landedCost = purchase !== undefined && freight !== undefined
        ? (Math.round(purchase * 100) + Math.round(freight * 100)) / 100
        : undefined;

    const allocation = (() => {
        if (purchase === undefined || freight === undefined || itemLines.length === 0) return undefined;

        const lines = [];
        for (const line of itemLines) {
            const quantity = lineQuantity(line);
            const cost = readLineCost(line.allocated_cost);
            if (quantity < 1 || cost === null) return undefined;
            lines.push({ quantity, allocated_cost: cost });
        }

        try {
            return { lines: allocateAcquisitionCosts(purchase, freight, lines) };
        } catch (error) {
            if (error instanceof AllocationError) return { error: error.message };
            throw error;
        }
    })();

    const allocationError = allocation && 'error' in allocation ? allocation.error : undefined;

    const costHint = (line: ItemLineDraft, index: number) => {
        const quantity = lineQuantity(line);
        const cost = readLineCost(line.allocated_cost);
        if (quantity < 1 || cost === null) return undefined;
        if (cost !== undefined) return explicitSplitHint(quantity, Math.round(cost * 100));

        const pricedLines = allocation && 'lines' in allocation ? allocation.lines : undefined;
        const assigned = pricedLines?.[index]?.allocated_cost;
        if (assigned !== undefined) return blankShareHint(quantity, Math.round(assigned * 100));
        if (allocationError) return undefined;
        return 'Leave blank to split the remaining landed cost';
    };

    const addItemLine = () => {
        setItemLines((lines) => [...lines, emptyItemLine(nextLineKey.current++)]);
    };

    const updateItemLine = (key: number, patch: Partial<ItemLineDraft>) => {
        setItemLines((lines) => lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    };

    const removeItemLine = (key: number) => {
        setItemLines((lines) => lines.filter((line) => line.key !== key));
    };

    const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
        if (tooManyItems || allocationError) return;
        if (itemLines.some((line) => readLineCost(line.allocated_cost) === null)) return;

        const formData = new FormData(e.currentTarget);
        const data = Object.fromEntries(formData);
        const manifestText = showManifest ? String(data.manifest ?? '').trim() : '';
        const payload: AcquisitionPayload = {
            supplier_name: String(data.supplier_name),
            purchase_date: String(data.purchase_date),
            purchase_price: parseFloat(data.purchase_price as string),
            freight_cost: parseFloat(data.freight_cost as string),
            manifest: manifestText === '' ? null : manifestText,
            notes: String(data.notes ?? ''),
            items: itemLines.map((line) => {
                const item = {
                    name: line.name,
                    sku: line.sku,
                    condition: line.condition as Item['condition'],
                    status: 'purchased' as const,
                    quantity: Number(line.quantity),
                };
                const cost = readLineCost(line.allocated_cost);
                return cost === undefined ? item : { ...item, allocated_cost: cost };
            }),
        };

        setFormData(payload);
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
                <FieldLabel htmlFor={purchaseDateId} required>Purchase date</FieldLabel>
                <input id={purchaseDateId} type="date" name="purchase_date" required className={cx(controlClass, 'h-9 px-3')} />
            </Field>
            <div className="sm:grid sm:grid-cols-2 sm:gap-2">
                <Field className="mb-2">
                    <FieldLabel htmlFor={purchasePriceId} required>Purchase price</FieldLabel>
                    <input
                        id={purchasePriceId}
                        type="text"
                        pattern="^\d*(\.\d{0,2})?$"
                        placeholder="0.00"
                        autoComplete="off"
                        required
                        className={cx(controlClass, 'h-9 px-3')}
                        inputMode="decimal"
                        name="purchase_price"
                        value={purchasePrice}
                        onChange={(event) => setPurchasePrice(event.target.value)}
                    />
                </Field>
                <Field className="mb-2">
                    <FieldLabel htmlFor={freightCostId} required>Freight cost</FieldLabel>
                    <input
                        id={freightCostId}
                        type="text"
                        pattern="^\d*(\.\d{0,2})?$"
                        placeholder="0.00"
                        autoComplete="off"
                        required
                        className={cx(controlClass, 'h-9 px-3')}
                        inputMode="decimal"
                        name="freight_cost"
                        value={freightCost}
                        onChange={(event) => setFreightCost(event.target.value)}
                    />
                </Field>
            </div>
            {landedCost !== undefined && (
                <FieldHint className="mb-2">Landed cost {formatCost(landedCost)}</FieldHint>
            )}
            <Field className="mb-2">
                <Checkbox
                    label="Add manifest"
                    checked={showManifest}
                    onChange={(event) => setShowManifest(event.target.checked)}
                />
            </Field>
            {showManifest && (
                <Field className="mb-2">
                    <Textarea label="Manifest" name="manifest" />
                </Field>
            )}
            <Field className="mb-2">
                <Textarea label="Notes" name="notes" />
            </Field>
            <div className="mb-2">
                <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-label text-fg">Items</h3>
                    {totalItems > 0 && <FieldHint>{totalItems} total</FieldHint>}
                </div>
                {itemLines.map((line, index) => (
                    <ItemLineRow
                        key={line.key}
                        line={line}
                        index={index}
                        costHint={costHint(line, index)}
                        onChange={(patch) => updateItemLine(line.key, patch)}
                        onRemove={() => removeItemLine(line.key)}
                    />
                ))}
                <Button variant="outline" className="w-full" onClick={addItemLine}>
                    <Icon size="sm"><PlusIcon /></Icon>
                    Add item
                </Button>
                {tooManyItems && (
                    <FieldError className="mt-2">
                        An acquisition can have at most {MAX_ITEMS_PER_ACQUISITION} items in total.
                    </FieldError>
                )}
            </div>
            {loadError && <FieldError className="mb-2">{loadError.message}</FieldError>}
            {allocationError && <FieldError className="mb-2">{allocationError}</FieldError>}
            {submitError && <FieldError className="mb-2">{submitError.message}</FieldError>}
            <Button type="submit" className="w-full" loading={isLoading || isSubmitting} disabled={tooManyItems || allocationError !== undefined}>
                {supplierName === '' ? 'Select supplier' : 'Upload'}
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

const ItemForm = ({ onSuccess }: { onSuccess: () => void }) => {
    const { showToast } = useToast();
    const [formData, setFormData] = useState<Partial<Item> | null>(null);
    const [acquisitions, setAcquisitions] = useState<Acquisition[]>([]);
    const [acquisitionId, setAcquisitionId] = useState('');
    const [itemCondition, setItemCondition] = useState<Item['condition'] | ''>('');
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<Error | null>(null);

    useEffect(() => {
        return request<AcquisitionPage>(`/acquisitions`, { setLoading: setIsLoading }).then((result) => {
            if (!result.ok) {
                return;
            }

            setAcquisitions(result.data.acquisitions);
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
            showToast({
                variant: 'success',
                title: 'Item uploaded',
                body: `${result.data.name} added to acquisition #${result.data.acquisition_id}.`,
            });
            onSuccess();
        });
    }, [formData, onSuccess, showToast]);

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
            <Button type="submit" className="w-full" loading={isLoading || isSubmitting}>
                Upload
            </Button>
        </form>
    );
};

const SupplierForm = ({ onSuccess }: { onSuccess: () => void }) => {
    const { showToast } = useToast();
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
            showToast({
                variant: 'success',
                title: 'Supplier uploaded',
                body: `${result.data.name} is ready to use.`,
            });
            onSuccess();
        });
    }, [formData, onSuccess, showToast]);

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
            <Button type="submit" className="w-full" loading={isSubmitting}>
                Upload
            </Button>
        </form>
    );
};

export const UploadForm = ({ open, onSuccess }: { open: boolean; onSuccess: () => void }) => {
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
            {uploadType === UploadType.Acquisition && <AcquisitionForm onSuccess={onSuccess} />}
            {uploadType === UploadType.Item && <ItemForm onSuccess={onSuccess} />}
            {uploadType === UploadType.Supplier && <SupplierForm onSuccess={onSuccess} />}
        </>
    );
};