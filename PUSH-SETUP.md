# OUTRANKED — Push Notification Setup (Apple + Android)

The client side is fully wired in outranked.html + sw.js. Three server steps make it live:

## 1. Generate VAPID keys (one time)
    npx web-push generate-vapid-keys
Copy the PUBLIC key into outranked.html → `const VAPID_PUBLIC_KEY = "..."`.
Keep the PRIVATE key secret (used in step 3).

## 2. Create the subscriptions table (Supabase SQL editor)
    create table if not exists push_subscriptions(
      endpoint text primary key,
      user_id uuid references profiles(id) on delete cascade,
      sub jsonb not null,
      created_at timestamptz default now());
    alter table push_subscriptions enable row level security;
    create policy "own subs" on push_subscriptions
      for all using (auth.uid()=user_id) with check (auth.uid()=user_id);

## 3. Sending pushes — Supabase Edge Function
    supabase functions new send-push
functions/send-push/index.ts:

    import webpush from "npm:web-push";
    webpush.setVapidDetails("mailto:you@theoutranked.com",
      Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

    Deno.serve(async (req) => {
      const { record } = await req.json();          // fired by DB webhook on insert
      const { createClient } = await import("npm:@supabase/supabase-js@2");
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const target = record.recipient_id;           // dms; adapt for group_messages
      const { data: subs } = await sb.from("push_subscriptions").select("sub").eq("user_id", target);
      await Promise.allSettled((subs||[]).map(s => webpush.sendNotification(
        s.sub, JSON.stringify({ title: "OUTRANKED", body: "New secure message", url: "/" })
      )));
      return new Response("ok");
    });

Deploy + secrets:
    supabase functions deploy send-push
    supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=...

Then Dashboard → Database → Webhooks: on INSERT into `dms` (and `group_messages`),
call the send-push function URL.

## Apple specifics (why it sometimes "doesn't work")
- iOS requires 16.4+ AND the app installed to Home Screen (Share → Add to Home Screen).
- Permission prompt must come from a user tap (the Enable button does this).
- Notifications land like native ones: lock screen, banners, badge on the chevron icon.
