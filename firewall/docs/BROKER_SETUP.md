# Broker setup and recovery (CloudAMQP / RabbitMQ)

How the message broker is laid out, who creates what, why it can disappear, and exactly how to rebuild
it. Written 2026-11-22 (Project 9, prerequisite H4) from the CloudAMQP management UI and the code.

**No secrets in this file.** The connection URL (with its password) lives only in `.env.dev` /
`.env.prod` as `CLOUDAMQP_URL`. Never paste it here, in a ticket, or in a screenshot.

---

## 1. What must exist

One CloudAMQP instance and one virtual host, shared by dev and production. Dev and production are kept
apart **only** by different queue names and routing-key prefixes (see `ralph/archive/specs/06-task0-broker-config.md`
for why: on a direct exchange, two queues bound with the same key would each get a copy).

| Object | Dev | Production | Settings |
|---|---|---|---|
| Exchange | `firewall.commands` | `firewall.commands` (the same one) | type **direct**, **durable**, not auto-delete |
| Queue | `noammazouz.rules` | `noammazouz.rules.prod` | type **classic**, **durable**, not auto-delete, not exclusive, **no extra arguments** |
| Binding (create) | `noammazouz.rule.create` | `noammazouz-prod.rule.create` | exchange → queue |
| Binding (delete) | `noammazouz.rule.delete` | `noammazouz-prod.rule.delete` | exchange → queue (Project 9) |
| Binding (status) | `noammazouz.rule.status` | `noammazouz-prod.rule.status` | exchange → queue (Project 9) |

The names come from the root `.env.dev` / `.env.prod`: `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`,
`RABBITMQ_ROUTING_PREFIX`. The routing key is always `<RABBITMQ_ROUTING_PREFIX>.rule.<create|delete|status>`.
If you change a name in an env file, change it here and on the broker too.

**State on 2026-11-22:** the dev queue exists with all three bindings (verified in the UI: Bindings (4) =
the default binding + the three above). **The production queue does not exist** — the README said it
was created by hand, so it most likely expired (section 3). Nothing in production uses it yet.
**Re-checked 2026-12-03** (Project 9 H5, by the user in the UI): dev Bindings (4), Ready 0. Sections 2 and 4
re-checked against the code the same day (spec 25) — the line numbers below are from that check.

## 2. Who creates what

| Object | Created by | What the code does |
|---|---|---|
| Exchange | **Node, automatically** | `RabbitMqCommandPublisher` runs `await channel.assertExchange(this.exchange, 'direct', { durable: true });` each time it opens a connection (`node-service/src/adapters/out/messaging/RabbitMqCommandPublisher.ts:147`) — if it is missing, Node recreates it on its next connect |
| Queue | **You, by hand** | Python only *checks* it exists — `await channel.get_queue(self._queue_name, ensure=True)`, a passive declare (`python-rule-service/src/adapters/inbound/rabbitmq/consumer.py:125`); it never creates it |
| Bindings | **You, by hand** | Nothing in the code creates or checks them up front. Node only *notices* a missing one when a publish is returned unroutable (section 4) |

This is deliberate: the services must not silently create broker topology with the wrong name (a typo
in an env file would otherwise create a new, empty queue that nobody reads).

## 3. Why it can disappear — the 28-day expiry

CloudAMQP applies policies to every queue automatically (you do not set them; you will see them on the
queue's page):

| Policy key | Value | Meaning |
|---|---|---|
| `expires` | `2419200000` ms = **28 days** | the queue is **deleted** after 28 days *unused* |
| `max-length` | `10000` | at most 10,000 messages in the queue |
| `max-length-bytes` | `1073741824` (1 GiB) | at most 1 GiB of messages |

**"Unused"** (RabbitMQ's definition) = **no consumer connected, no `basic.get`, no re-declare** for the
whole period. **Publishing does not count** — Node can keep sending and the timer still runs. When the
queue expires, RabbitMQ deletes it **together with its bindings and every message still in it**.

What keeps it alive: running the Python service (it is a consumer) at least once every 28 days, or using
*Get messages* on the queue page.

**Overflow (not tested, read from the policy):** the policy sets no `overflow`, so RabbitMQ's default
**drop-head** applies — once 10,000 messages (or 1 GiB) are waiting, the **oldest** are discarded
silently to make room. This only matters if the consumer is down for a long time while Node keeps
publishing.

## 4. How you notice it is gone

| Where | Symptom |
|---|---|
| Python service | refuses to start: `Unable to connect to the message broker or open the queue.` (`consumer.py:136`, BROKER_UNAVAILABLE; the passive queue check fails) |
| Node (5.0.0, Project 9 spec 22 on) | write endpoints return **503** `{"status":"error","code":"MESSAGE_BROKER_UNAVAILABLE","message":"Command could not be routed to the message queue"}` — the publish is `mandatory: true` (`RabbitMqCommandPublisher.ts:72`), the broker hands it back with `basic.return`, and Node checks for it after `waitForConfirms()` (`:99-106`) instead of answering 202 for a lost command. Log: `Command was not routed to any queue` |
| Node (4.x, history) | 202, but the message was **dropped** by the broker — nothing arrived in Python |
| Management UI | *Queues and Streams* does not list the queue |

## 5. Recreate it — step by step (management UI)

Log in at **customer.cloudamqp.com** → your instance → **RabbitMQ Manager**.

### 5.1 The queue

1. **Queues and Streams** tab → expand **Add a new queue** (below the list).
2. Fill in:
   | Field | Value |
   |---|---|
   | Virtual host | the instance's vhost (the only one in the list) |
   | Type | **Classic** |
   | Name | `noammazouz.rules` (production: `noammazouz.rules.prod`) |
   | Durability | **Durable** |
   | Auto delete | **No** |
   | Arguments | leave empty |
3. Click **Add queue**. It appears in the list with Features `D` (durable); the policies `default` and
   `…-max-length` attach to it by themselves within seconds.

### 5.2 The bindings

1. Click the queue's name → scroll to **Add binding to this queue**.
2. Three times, once per key — From exchange `firewall.commands`, Routing key one of the following,
   Arguments empty, **Bind**:
   - dev: `noammazouz.rule.create`, `noammazouz.rule.delete`, `noammazouz.rule.status`
   - production: `noammazouz-prod.rule.create`, `noammazouz-prod.rule.delete`, `noammazouz-prod.rule.status`
3. Keys are case-sensitive; dots between parts; the production prefix has a **dash**
   (`noammazouz-prod`). No spaces.

If `firewall.commands` is not in the *From exchange* list, start Node once (`npm run dev` in
`node-service/`) — it recreates the exchange on connect — then come back.

### 5.3 Verify

1. On the queue page: **Bindings (4)** — the default binding plus the three rows from `firewall.commands`.
2. From `python-rule-service/` with the env loaded (`set -a; source ../.env.dev; source .env.dev; set +a`):
   `PYTHONPATH=src python scripts/queue_status.py` → `messages=0 consumers=0`.
3. Start the Python service; its log shows the consumer started, and the UI shows **Consumers (1)**.
4. After Project 9 spec 22: one request to each write endpoint returns **202**, not 503.

## 6. Never

- **Unbind, Delete or Purge** anything you did not just create — you lose real commands.
- Bind the dev queue with a `noammazouz-prod.*` key or the reverse — the two environments would read
  each other's commands.
- Put the `CLOUDAMQP_URL` in this file, a commit, or a screenshot.
