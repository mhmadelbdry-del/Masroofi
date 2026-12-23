-- Who each member is, for the avatar beside their name. The household sets it for
-- both people when it is created; an account from before this column simply has
-- no answer, and the avatar falls back to reading the name.
alter table household_members add column if not exists gender text;

comment on column household_members.gender is 'male | female | null (not answered)';
