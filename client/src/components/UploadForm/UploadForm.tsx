import { useState, useEffect, useId, useRef } from "react";

import { Checkbox, Field, FieldError, FieldLabel, Select, Textarea, Button, TextField, FieldHint, Icon, PlusIcon, CloseIcon, useToast } from "@/components"
import { controlClass } from "@/components/styles";
import { cx } from "@/utils";
import { request } from "@/api/request";
import type { Acquisition } from "@server/acquisition/acquisition.schema";
import type { CreateSupplierRequest, Supplier } from "@server/supplier/supplier.schema";
import { ItemCondition, ItemConditionLabel, MAX_ITEMS_PER_ACQUISITION } from "@server/item/item.schema";
import { formatCost } from "@server/shared/utils";
import {
    landedCost as computeLandedCost,
    lineCostHint,
    previewAllocation,
    readLineCost,
    readMoney,
} from "./costs";
import {
    buildAcquisitionPayload,
    emptyItemLine,
    lineQuantity,
    type AcquisitionPayload,
    type ItemLineDraft,
} from "./itemLines";
import { isAcquisitionSupplierReady, validateNewSupplierName } from "./newSupplier";

const uploadErrorMessage = (error: Error, byStatus: Record<string, string>, fallback: string) =>
    byStatus[error.message] ?? fallback;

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
                onChange={(event) => {
                    const parsed = ItemCondition.safeParse(event.target.value);
                    if (parsed.success) onChange({ condition: parsed.data });
                }}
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

export const AcquisitionForm = ({ onSuccess }: { onSuccess: () => void }) => {
    const { showToast } = useToast();
    const [formData, setFormData] = useState<AcquisitionPayload | null>(null);
    const [itemLines, setItemLines] = useState<ItemLineDraft[]>([]);
    const [purchasePrice, setPurchasePrice] = useState('');
    const [freightCost, setFreightCost] = useState('');
    const nextLineKey = useRef(0);
    const [suppliers, setSuppliers] = useState<string[]>([]);
    const [supplierName, setSupplierName] = useState<Supplier['name'] | ''>('');
    const [addingNewSupplier, setAddingNewSupplier] = useState(false);
    const [newSupplierName, setNewSupplierName] = useState('');
    const [newSupplierConfirm, setNewSupplierConfirm] = useState('');
    const [newSupplierError, setNewSupplierError] = useState<string | undefined>();
    const [isAddingSupplier, setIsAddingSupplier] = useState(false);
    const [showManifest, setShowManifest] = useState(false);

    // Request states
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const supplierReady = isAcquisitionSupplierReady(addingNewSupplier, supplierName);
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
                const message = uploadErrorMessage(result.error, {
                    'HTTP 404': 'Supplier does not exist.',
                    'HTTP 409': 'Acquisition already exists.',
                }, 'Could not save this acquisition. Please try again.');
                showToast({
                    variant: 'error',
                    title: 'Acquisition not uploaded',
                    body: message,
                });
                return;
            }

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
                const message = uploadErrorMessage(result.error, {
                    'HTTP 404': 'No suppliers found.',
                }, 'Could not load suppliers. Please try again.');
                showToast({
                    variant: 'error',
                    title: 'Acquisition not uploaded',
                    body: message,
                });
                return;
            }

            setSuppliers(result.data);
        });
    }, []);

    const totalItems = itemLines.reduce((total, line) => total + lineQuantity(line), 0);
    const tooManyItems = totalItems > MAX_ITEMS_PER_ACQUISITION;
    const purchase = readMoney(purchasePrice);
    const freight = readMoney(freightCost);
    const landedCost = computeLandedCost(purchase, freight);
    const allocation = previewAllocation(purchase, freight, itemLines);
    const allocationError = allocation && 'error' in allocation ? allocation.error : undefined;

    const addItemLine = () => {
        setItemLines((lines) => [...lines, emptyItemLine(nextLineKey.current++)]);
    };

    const updateItemLine = (key: number, patch: Partial<ItemLineDraft>) => {
        setItemLines((lines) => lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    };

    const removeItemLine = (key: number) => {
        setItemLines((lines) => lines.filter((line) => line.key !== key));
    };

    const handleToggleNewSupplier = (checked: boolean) => {
        setAddingNewSupplier(checked);
        setNewSupplierError(undefined);
        if (checked) {
            setSupplierName('');
            return;
        }
        setNewSupplierName('');
        setNewSupplierConfirm('');
    };

    const handleAddSupplier = () => {
        const validated = validateNewSupplierName(newSupplierName, newSupplierConfirm, suppliers);
        if (!validated.ok) {
            setNewSupplierError(validated.error);
            return;
        }

        setNewSupplierError(undefined);
        return request<Supplier>(`/suppliers`, {
            method: 'POST',
            body: { name: validated.name } satisfies CreateSupplierRequest,
            setLoading: setIsAddingSupplier,
        }).then((result) => {
            if (!result.ok) {
                const message = uploadErrorMessage(result.error, {
                    'HTTP 409': 'Supplier already exists.',
                }, 'Could not save this supplier. Please try again.');
                setNewSupplierError(message);
                showToast({
                    variant: 'error',
                    title: 'Supplier not uploaded',
                    body: message,
                });
                return;
            }

            const createdName = result.data.name;
            setSuppliers((list) => list.includes(createdName) ? list : [...list, createdName]);
            setSupplierName(createdName);
            setAddingNewSupplier(false);
            setNewSupplierName('');
            setNewSupplierConfirm('');
            setNewSupplierError(undefined);
            showToast({
                variant: 'success',
                title: 'Supplier uploaded',
                body: `${createdName} is ready to use.`,
            });
        });
    };

    const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!supplierReady || tooManyItems || allocationError) return;
        if (itemLines.some((line) => readLineCost(line.allocated_cost) === null)) return;

        const formData = new FormData(e.currentTarget);
        const data = Object.fromEntries(formData);
        const manifestText = showManifest ? String(data.manifest ?? '').trim() : '';
        setFormData(buildAcquisitionPayload({
            supplier_name: supplierName,
            purchase_date: String(data.purchase_date),
            purchase_price: parseFloat(typeof data.purchase_price === "string" ? data.purchase_price : ""),
            freight_cost: parseFloat(typeof data.freight_cost === "string" ? data.freight_cost : ""),
            manifest: manifestText === '' ? null : manifestText,
            notes: String(data.notes ?? ''),
            itemLines,
        }));
    };

    return (
        <form onSubmit={handleSubmit}>
            {!addingNewSupplier && (
                <Field className="mb-2">
                    <Select
                        label="Supplier name"
                        name="supplier_name"
                        required
                        value={supplierName}
                        onChange={(event) => setSupplierName(event.target.value satisfies Supplier['name'])}
                    >
                        <option value="" disabled>Select</option>
                        {suppliers.length > 0
                            ? suppliers.map((supplier) => (
                                <option key={supplier} value={supplier}>{supplier}</option>
                            ))
                            : <option value="" disabled>No suppliers found</option>}
                    </Select>
                </Field>
            )}
            <Field className="mb-2">
                <Checkbox
                    label="Add new supplier"
                    checked={addingNewSupplier}
                    onChange={(event) => handleToggleNewSupplier(event.target.checked)}
                />
            </Field>
            {addingNewSupplier && (
                <div className="mb-2">
                    <Field className="mb-2">
                        <TextField
                            label="Supplier name"
                            value={newSupplierName}
                            onChange={(event) => {
                                setNewSupplierName(event.target.value);
                                setNewSupplierError(undefined);
                            }}
                            autoComplete="off"
                        />
                    </Field>
                    <Field className="mb-2">
                        <TextField
                            label="Confirm supplier name"
                            value={newSupplierConfirm}
                            onChange={(event) => {
                                setNewSupplierConfirm(event.target.value);
                                setNewSupplierError(undefined);
                            }}
                            autoComplete="off"
                        />
                    </Field>
                    {newSupplierError && <FieldError className="mb-2">{newSupplierError}</FieldError>}
                    <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        loading={isAddingSupplier}
                        onClick={handleAddSupplier}
                    >
                        Add supplier
                    </Button>
                </div>
            )}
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
                        costHint={lineCostHint(line, index, allocation)}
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
            <Button
                type="submit"
                className="w-full"
                loading={isLoading || isSubmitting}
                disabled={!supplierReady || tooManyItems || allocationError !== undefined}
            >
                {!supplierReady ? 'Select supplier' : 'Upload'}
            </Button>
        </form >
    );
};
