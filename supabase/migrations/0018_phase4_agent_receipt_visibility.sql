-- Gap found live-testing the commission ledger: warehouse_receipts_select
-- (0004) had no clause for an agent, so both the agent's own
-- commission-ledger screen and the admin agents screen would silently show
-- zero accrued commission for every agent regardless of real receipts --
-- RLS just filtered every row out rather than erroring, so this wouldn't
-- have surfaced without actually querying it as an agent. Same pattern as
-- 0012's operator/farmer-profile fix in Phase 2.
drop policy if exists warehouse_receipts_select on public.warehouse_receipts;
create policy warehouse_receipts_select on public.warehouse_receipts for select to authenticated
using (
  farmer_id = auth.uid()
  or warehouse_id = public.current_warehouse_id()
  or public.is_admin()
  or (
    public.current_role() = 'agent'
    and exists (
      select 1 from public.profiles p
      where p.id = warehouse_receipts.farmer_id
        and p.agent_id = public.current_agent_id()
    )
  )
);
