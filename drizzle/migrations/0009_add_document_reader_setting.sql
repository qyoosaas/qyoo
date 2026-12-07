INSERT INTO public.settings (company_id, key, label, group_name, value, description)
SELECT
  'a0000000-0000-4000-8000-000000000001',
  'document_intelligence',
  'Self-hosted document reader',
  'document_intelligence',
  '{"enabled":false,"provider":"paddle","service_url":""}'::jsonb,
  'Connect PaddleOCR / PP-StructureV3 or Docling without sending documents to a paid OCR service.'
WHERE NOT EXISTS (
  SELECT 1 FROM public.settings
  WHERE company_id = 'a0000000-0000-4000-8000-000000000001'
    AND key = 'document_intelligence'
);