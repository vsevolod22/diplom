export function downloadJsonFile(filename: string, serializedJson: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([serializedJson], { type: 'application/json' }));
  try {
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Let the browser consume the URL before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
