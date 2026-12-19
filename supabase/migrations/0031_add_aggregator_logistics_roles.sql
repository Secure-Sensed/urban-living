-- Phase M1b: two new self-registerable roles. Added in their own migration because a new enum value
-- cannot be used in the transaction that creates it. No policy grants these roles access to anything
-- beyond their own profile and notifications until their features land (M3/M4).
alter type user_role add value if not exists 'aggregator';
alter type user_role add value if not exists 'logistics';
