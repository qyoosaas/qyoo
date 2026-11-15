CREATE OR REPLACE FUNCTION public.is_company_member(_company uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND company_id = _company)
$$;
CREATE OR REPLACE FUNCTION public.is_member()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_company_member(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_member() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.is_company_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_member() TO authenticated;

DO $$
DECLARE r record; pred text;
  child jsonb := '{
    "bom_items":["bom_id","boms"],
    "credit_note_items":["credit_note_id","credit_notes"],
    "delivery_note_items":["delivery_note_id","delivery_notes"],
    "document_links":["document_id","documents"],
    "document_upload_events":["document_upload_id","document_uploads"],
    "exception_actions":["exception_id","exceptions"],
    "goods_receipt_items":["goods_receipt_id","goods_receipts"],
    "invoice_items":["invoice_id","invoices"],
    "journal_entry_lines":["journal_entry_id","journal_entries"],
    "production_materials":["production_order_id","production_orders"],
    "production_outputs":["production_order_id","production_orders"],
    "purchase_order_items":["purchase_order_id","purchase_orders"],
    "sales_order_items":["sales_order_id","sales_orders"],
    "supplier_bill_items":["supplier_bill_id","supplier_bills"]
  }';
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies
    WHERE schemaname='public' AND permissive='PERMISSIVE' AND qual='true' AND tablename <> 'user_roles'
  LOOP
    IF r.tablename = 'companies' THEN
      pred := 'public.is_company_member(id)';
    ELSIF r.tablename = 'profiles' THEN
      pred := 'id = auth.uid() OR public.is_company_member(company_id)';
    ELSIF child ? r.tablename THEN
      pred := format('EXISTS (SELECT 1 FROM public.%I p WHERE p.id = %I AND public.is_company_member(p.company_id))',
        child->r.tablename->>1, child->r.tablename->>0);
    ELSE
      pred := 'public.is_company_member(company_id)';
    END IF;
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
    EXECUTE format('CREATE POLICY company_members ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)', r.tablename, pred, pred);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Authenticated users read documents bucket" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users upload to documents bucket" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users update documents bucket" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users delete documents bucket" ON storage.objects;
CREATE POLICY "Members read documents bucket" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'documents' AND public.is_member());
CREATE POLICY "Members upload to documents bucket" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'documents' AND public.is_member() AND public.can_edit());
CREATE POLICY "Members update documents bucket" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'documents' AND public.is_member() AND public.can_edit()) WITH CHECK (bucket_id = 'documents' AND public.is_member() AND public.can_edit());
CREATE POLICY "Members delete documents bucket" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'documents' AND public.is_member() AND public.can_edit());