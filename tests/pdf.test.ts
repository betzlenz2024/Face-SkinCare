import { describe, expect, it } from "vitest";
import { MAX_PDF_CHARS, PdfError, extractPdf } from "@/lib/pdf";
import { fitDocuments } from "@/lib/pdf-fit";

/** Gumagawa ng minimal na valid PDF na may isang linya ng text. */
function makePdf(text: string, pages = 1): Uint8Array {
  const objects: string[] = [
    "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj",
    `2 0 obj<</Type/Pages/Kids[${Array.from({ length: pages }, (_, i) => `${3 + i * 2} 0 R`).join(" ")}]/Count ${pages}>>endobj`,
  ];

  for (let page = 0; page < pages; page += 1) {
    const pageObj = 3 + page * 2;
    const contentObj = pageObj + 1;
    objects.push(
      `${pageObj} 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</Font<</F1 99 0 R>>>>/Contents ${contentObj} 0 R>>endobj`,
    );
    const lines = text.split("\n").map((line) => `(${line}) Tj T*`);
    const stream = ["BT", "/F1 10 Tf", "14 TL", "20 780 Td", ...lines, "ET"].join("\n");
    objects.push(`${contentObj} 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj`);
  }

  objects.push("99 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj");

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const object of objects) {
    offsets.push(pdf.length);
    pdf += `${object}\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

  return new Uint8Array(Buffer.from(pdf, "latin1"));
}

describe("extractPdf", () => {
  it("kinukuha ang text at bilang ng pahina", async () => {
    const result = await extractPdf(makePdf("Hello Student AI report about thesis writing"));
    expect(result.text).toBe("Hello Student AI report about thesis writing");
    expect(result.pages).toBe(1);
    expect(result.truncated).toBe(false);
  });

  it("binabasa ang lahat ng pahina", async () => {
    const result = await extractPdf(makePdf("Page text about enrollment", 3));
    expect(result.pages).toBe(3);
    expect(result.text.match(/Page text about enrollment/g)).toHaveLength(3);
  });

  it("tinatanggihan ang file na hindi PDF", async () => {
    await expect(extractPdf(new Uint8Array([1, 2, 3, 4]))).rejects.toBeInstanceOf(PdfError);
  });

  it("sinasabing walang text kapag blangko ang pahina", async () => {
    await expect(extractPdf(makePdf("", 1))).rejects.toMatchObject({ reason: "no_text" });
  });

  it("hindi lumalampas sa limitasyon ng haba", async () => {
    const line = "lorem ipsum dolor sit amet consectetur adipiscing elit ".repeat(2);
    const page = Array.from({ length: 80 }, () => line).join("\n");
    const result = await extractPdf(makePdf(page, 40));

    expect(result.pages).toBe(40);
    expect(result.text.length).toBeLessThanOrEqual(MAX_PDF_CHARS);
    expect(result.truncated).toBe(true);
    expect(result.text.endsWith(" ")).toBe(false);
  });

  it("tinatanggihan ang PDF na sobra sa 60 pahina", async () => {
    await expect(extractPdf(makePdf("Page text about enrollment", 61))).rejects.toMatchObject({
      reason: "too_many_pages",
    });
  });
});

describe("fitDocuments", () => {
  const document = (content: string, filename = "a.pdf") => ({ filename, pages: 1, content });

  it("hinahayaan ang buong PDF kapag kasya", () => {
    const result = fitDocuments([document("maikli lang")], 1_000);
    expect(result.documents[0].content).toBe("maikli lang");
    expect(result.truncated).toBe(false);
    expect(result.tokens).toBeGreaterThan(0);
  });

  it("pinuputol ang PDF na lumampas sa budget", () => {
    const result = fitDocuments([document("salita ".repeat(2_000))], 200);
    expect(result.truncated).toBe(true);
    expect(result.tokens).toBeLessThanOrEqual(210);
  });

  it("inaalis ang PDF kapag walang natirang budget", () => {
    const result = fitDocuments([document("kahit ano")], 0);
    expect(result.documents).toHaveLength(0);
    expect(result.truncated).toBe(true);
  });

  it("hindi lumalampas sa budget kahit dalawa ang PDF", () => {
    const result = fitDocuments(
      [document("a ".repeat(300), "a.pdf"), document("b ".repeat(300), "b.pdf")],
      100,
    );
    expect(result.tokens).toBeLessThanOrEqual(105);
    expect(result.truncated).toBe(true);
  });
});
