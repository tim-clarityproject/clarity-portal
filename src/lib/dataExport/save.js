// Hands a finished file to the browser as a download (the ZIP of Download my data), as saveFile.js does a PDF.

/**
 * @param {Uint8Array} bytes
 * @param {string} fileName
 * @param {string} type
 * @returns {string} the file name
 */
export function saveFile(bytes, fileName, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000)?.unref?.();
  return fileName;
}
