export function assignFilesToInput(
  inputElement: HTMLInputElement | null,
  files: File[],
): boolean {
  if (!inputElement || typeof DataTransfer === 'undefined') {
    return false;
  }

  const dataTransfer = new DataTransfer();
  for (const file of files) {
    dataTransfer.items.add(file);
  }

  inputElement.files = dataTransfer.files;
  inputElement.dispatchEvent(new Event('change', { bubbles: true }));

  return true;
}

export function extractClipboardFiles(
  items: DataTransferItemList | null | undefined,
): File[] {
  if (!items) {
    return [];
  }

  const files: File[] = [];
  for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
    const item = items[itemIndex];
    if (!item || item.kind !== 'file') {
      continue;
    }

    const file = item.getAsFile();
    if (file) {
      files.push(file);
    }
  }

  return files;
}
