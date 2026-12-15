import { dialog } from 'electron'
import { tr } from '../language'
import { readFile } from 'fs/promises'
import { basename, extname } from 'path'
import { nanoid } from 'nanoid'
import type { DocumentRecord, ImportedDocument, SourceFormat } from '../../shared/types'
import { extractDocxParagraphs } from './docx'
import { extractOdtParagraphs } from './odt'
import { extractPdfParagraphs } from './pdf'
import { extractTxtParagraphs } from './txt'

const SUPPORTED_EXTENSIONS: SourceFormat[] = ['docx', 'odt', 'txt', 'pdf']

function isSupportedExtension(ext: string): ext is SourceFormat {
  return (SUPPORTED_EXTENSIONS as string[]).includes(ext)
}

/** Opens a native file picker and imports the chosen document. Returns null
 * if the user canceled. */
export async function importDocumentDialog(): Promise<ImportedDocument | null> {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [
      { name: tr('Documents (Word, OpenDocument, Text, PDF)', 'Documents (Word, OpenDocument, texte, PDF)'), extensions: SUPPORTED_EXTENSIONS },
      { name: tr('Word document', 'Document Word'), extensions: ['docx'] },
      { name: tr('OpenDocument text', 'Texte OpenDocument'), extensions: ['odt'] },
      { name: tr('Plain text', 'Texte brut'), extensions: ['txt'] },
      { name: tr('PDF (text or OCR’d scan)', 'PDF (texte ou scan océrisé)'), extensions: ['pdf'] }
    ]
  })
  if (result.canceled || result.filePaths.length === 0) return null

  const filePath = result.filePaths[0]
  const ext = extname(filePath).slice(1).toLowerCase()
  if (!isSupportedExtension(ext)) {
    throw new Error(tr(`Unsupported file type: .${ext}`, `Type de fichier non pris en charge : .${ext}`))
  }

  const bytes = await readFile(filePath)
  let paragraphs: string[]
  if (ext === 'docx') paragraphs = await extractDocxParagraphs(bytes)
  else if (ext === 'odt') paragraphs = await extractOdtParagraphs(bytes)
  else if (ext === 'pdf') {
    paragraphs = await extractPdfParagraphs(new Uint8Array(bytes))
    if (paragraphs.length === 0) {
      throw new Error(
        'This PDF has no text layer to import — it is probably a scan that has not been OCR’d. Run it through an OCR tool first, then import the result.'
      )
    }
  } else paragraphs = extractTxtParagraphs(bytes.toString('utf-8'))

  const id = nanoid()
  const document: DocumentRecord = {
    id,
    title: basename(filePath, extname(filePath)),
    paragraphs,
    sourceFormat: ext,
    assetRelPath: `documents/${id}${extname(filePath)}`,
    importedAt: new Date().toISOString(),
    attributes: {}
  }

  return { document, assetBytes: new Uint8Array(bytes) }
}
