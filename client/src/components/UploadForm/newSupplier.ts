export const validateNewSupplierName = (
  nameInput: string,
  confirmInput: string,
  existingNames: readonly string[],
): { ok: true; name: string } | { ok: false; error: string } => {
  const name = nameInput.trim();
  const confirm = confirmInput.trim();

  if (name === '' || confirm === '') {
    return { ok: false, error: 'Enter and confirm the supplier name.' };
  }
  if (name !== confirm) {
    return { ok: false, error: 'Names do not match.' };
  }
  if (existingNames.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: 'Supplier already exists.' };
  }

  return { ok: true, name };
};

export const isAcquisitionSupplierReady = (
  addingNewSupplier: boolean,
  supplierName: string,
): boolean => !addingNewSupplier && supplierName !== '';
