-- Catalog of a business (Business data -> Puppies for the breeder): config.catalog in business_data, a list of
-- { id, name, breed, sex, colour, birth_date, price, status, photo, note }. The AI prompt lists the items that are
-- not sold. Photos go to the public bucket "photos" through a signed upload URL from the admin function
-- (action photo-upload, owner only). File names start with the business id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The breeder gets an empty catalog with the label "Puppies", and four FAQ questions become web chat
-- quick replies (the same as the seed files in docs/crm-demo-local/businesses/westernpurebreeds).
update public.business_data
set config = jsonb_set(
      jsonb_set(config || '{"catalog": []}'::jsonb, '{labels,catalog}', '"Puppies"', true),
      '{knowledge_base,faq}',
      (select coalesce(jsonb_agg(case when f ->> 'q' in ('Do you have puppies available?', 'How much is a puppy?',
                                                         'Can I come to see the puppies?', 'What is the adoption process?')
                                      then f || '{"quick": true}'::jsonb else f end order by n), '[]'::jsonb)
         from jsonb_array_elements(config -> 'knowledge_base' -> 'faq') with ordinality as x(f, n))),
    updated_at = now()
where business = 'westernpurebreeds' and not (config ? 'catalog');
