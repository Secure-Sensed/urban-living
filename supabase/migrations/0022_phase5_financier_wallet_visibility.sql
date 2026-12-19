-- Gap found writing the financier Portfolio screen: wallet_transactions_select
-- (0004) only lets you see a row where *you* are the beneficiary --
-- disbursements always credit the farmer/supplier, never the financier, so
-- a financier had no way to see the transactions drawn against their own
-- pool at all (exposure tracking would have silently shown ₦0 regardless of
-- real disbursements, same failure shape as 0012/0018's earlier gaps).
drop policy if exists wallet_transactions_select on public.wallet_transactions;
create policy wallet_transactions_select on public.wallet_transactions for select to authenticated
using (
  beneficiary_id = auth.uid()
  or beneficiary_organisation_id = public.current_organisation_id()
  or public.is_admin()
  or exists (
    select 1 from public.liquidity_pools p
    where p.id = wallet_transactions.pool_id and p.funder_organisation_id = public.current_organisation_id()
  )
);
