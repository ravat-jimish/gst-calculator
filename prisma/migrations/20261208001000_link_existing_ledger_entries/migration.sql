INSERT INTO "BuiltInvoice" ("id", "entryId", "businessId", "document", "template", "status", "totalMinor", "updatedAt")
SELECT
    'ledger:' || e.id,
    e.id,
    e."businessId",
    jsonb_build_object(
        'type', e.type, 'number', e.invoice, 'date', to_char(e.date, 'YYYY-MM-DD'),
        'client', jsonb_build_object('name', coalesce(e."referenceName", ''), 'gstin', '', 'address', ''),
        'business', jsonb_build_object('name', b.name, 'gstin', b.gstin, 'address', coalesce(b.address, '')),
        'interstate', e.interstate, 'placeOfSupply', '', 'reverseCharge', false, 'lines', '[]'::jsonb
    ),
    'modern',
    'saved',
    coalesce(e."inclusivePaise", e."taxablePaise" + CASE WHEN e.interstate
        THEN round(e."taxablePaise"::numeric * e."rateBps" / 10000)::bigint
        ELSE 2 * round(e."taxablePaise"::numeric * e."rateBps" / 20000)::bigint
    END),
    e."createdAt"
FROM "Entry" e
JOIN "Business" b ON b.id = e."businessId"
WHERE NOT EXISTS (SELECT 1 FROM "BuiltInvoice" i WHERE i."entryId" = e.id)
ON CONFLICT ("entryId") DO NOTHING;
