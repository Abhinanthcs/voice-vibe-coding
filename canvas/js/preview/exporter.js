/**
 * Trigger a client-side download for a generated HTML document.
 * @param {string} htmlContent
 * @param {string} [filename="exported-page.html"]
 */
export function downloadHtmlFile(htmlContent, filename = "exported-page.html") {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
