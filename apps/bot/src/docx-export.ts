import { writeFile } from 'node:fs/promises';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

function paragraphsFromText(text: string): Paragraph[] {
  const lines = text.split(/\r?\n/);
  if (!lines.length) return [new Paragraph({ children: [new TextRun('')] })];
  return lines.map(
    (line) =>
      new Paragraph({
        children: [new TextRun(line || ' ')],
        spacing: { after: 120 },
      }),
  );
}

export async function writeTranscriptionDocx(options: {
  outputPath: string;
  sourceLabel: string;
  transcript: string;
  report: string;
  sttModel: string;
  summaryModel: string;
}): Promise<string> {
  const date = new Date().toISOString();
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: 'Транскрибация PREPROMO',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            children: [
              new TextRun({ text: 'Источник: ', bold: true }),
              new TextRun(options.sourceLabel),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: 'Дата: ', bold: true }),
              new TextRun(date),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: 'STT: ', bold: true }),
              new TextRun(options.sttModel),
              new TextRun(' · Отчёт: '),
              new TextRun(options.summaryModel),
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: 'Итоговый протокол',
            heading: HeadingLevel.HEADING_2,
          }),
          ...paragraphsFromText(options.report),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: 'Приложение: полный транскрипт',
            heading: HeadingLevel.HEADING_2,
          }),
          ...paragraphsFromText(options.transcript),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  await writeFile(options.outputPath, buffer);
  return options.outputPath;
}
