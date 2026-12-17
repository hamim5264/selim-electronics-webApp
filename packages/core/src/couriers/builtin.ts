// Couriers DevEngine comes with. They are ordinary definitions: Super Admin can change them, switch them off, or copy
// one to start a new courier. Written from the couriers' own client libraries and public documents (December 2026).
import type { CourierDefinition } from "./definition.ts";

export const MANUAL: CourierDefinition = {
  key: "manual", name: "Other / manual", nameBn: "অন্যান্য / ম্যানুয়াল", api: false, fields: [], statuses: {},
  help: "Sundarban, SA Paribahan or your own rider: type the tracking number from the slip", helpBn: "সুন্দরবন, এসএ পরিবহন বা নিজের রাইডার: স্লিপের ট্র্যাকিং নম্বর লিখুন",
};

export const STEADFAST: CourierDefinition = {
  key: "steadfast", name: "Steadfast", nameBn: "স্টেডফাস্ট", api: true, website: "https://steadfast.com.bd",
  help: "Steadfast panel → API: copy the Api Key and the Secret Key", helpBn: "স্টেডফাস্ট প্যানেল → API: Api Key ও Secret Key কপি করুন",
  baseUrl: { live: "https://portal.packzy.com/api/v1" },
  fields: [{ key: "api_key", label: "Api Key", secret: true }, { key: "secret_key", label: "Secret Key", secret: true }],
  headers: { "Api-Key": "{{fields.api_key}}", "Secret-Key": "{{fields.secret_key}}" },
  test: { method: "GET", path: "/get_balance" },
  book: {
    method: "POST", path: "/create_order",
    body: {
      invoice: "{{order.number}}", recipient_name: "{{order.name | max:100}}", recipient_phone: "{{order.phone}}", recipient_address: "{{order.address | max:250}}",
      cod_amount: "{{order.cod | wholetaka}}", note: "{{order.note | max:480}}", item_description: "{{order.items | max:250}}",
    },
    consignmentPath: "consignment.consignment_id", trackingPath: "consignment.tracking_code",
  },
  status: { method: "GET", path: "/status_by_cid/{{consignmentId}}", statusPath: "delivery_status" },
  statuses: {
    pending: "picked_up", in_review: "ignore", hold: "check", unknown: "check", exceptional: "check",
    delivered: "delivered", delivered_approval_pending: "ignore", partial_delivered: "check", partial_delivered_approval_pending: "ignore", unknown_approval_pending: "ignore",
    cancelled: "returning", cancelled_approval_pending: "ignore",
    cancelled_return_proccessing: "returning", cancelled_return_processing: "returning", cancelled_return_rider_assigned: "returning", cancelled_return_received: "returned",
    partial_delivered_return_proccessing: "check", partial_delivered_return_processing: "check", partial_delivered_return_rider_assigned: "check", partial_delivered_return_received: "check",
  },
  webhook: {
    auth: { kind: "bearer" }, consignmentPath: "consignment_id", statusPath: "status", notePath: "tracking_message", timePath: "updated_at", feePath: "delivery_charge", collectedPath: "cod_amount",
    reply: { status: 200, body: { status: "success", message: "Webhook received successfully." } },
  },
  trackingUrl: "https://steadfast.com.bd/t/{{trackingCode}}",
};

export const PATHAO: CourierDefinition = {
  key: "pathao", name: "Pathao", nameBn: "পাঠাও", api: true, website: "https://merchant.pathao.com",
  help: "Pathao merchant panel → Developers API: copy the Client ID and the Client Secret", helpBn: "পাঠাও মার্চেন্ট প্যানেল → Developers API: Client ID ও Client Secret কপি করুন",
  baseUrl: { live: "https://api-hermes.pathao.com", sandbox: "https://courier-api-sandbox.pathao.com" },
  fields: [
    { key: "client_id", label: "Client ID", secret: true }, { key: "client_secret", label: "Client Secret", secret: true },
    { key: "store_id", label: "Pickup store", labelBn: "পিকআপ স্টোর", store: true },
  ],
  headers: { Authorization: "Bearer {{token}}" },
  login: { method: "POST", path: "/aladdin/api/v1/external/login", body: { client_id: "{{fields.client_id}}", client_secret: "{{fields.client_secret}}" }, tokenPath: "access_token,data.access_token", expiresPath: "expires_in,data.expires_in" },
  test: { method: "GET", path: "/aladdin/api/v1/user/short-info" },
  stores: { method: "GET", path: "/aladdin/api/v1/stores", listPath: "data.data", idPath: "store_id", namePath: "store_name" },
  areas: [
    { key: "city", label: "City", labelBn: "শহর", method: "GET", path: "/aladdin/api/v1/city-list", listPath: "data.data", idPath: "city_id", namePath: "city_name", match: "district" },
    { key: "zone", label: "Zone", labelBn: "জোন", method: "GET", path: "/aladdin/api/v1/cities/{{area.city}}/zone-list", listPath: "data.data", idPath: "zone_id", namePath: "zone_name", match: "upazila" },
    { key: "area", label: "Area", labelBn: "এলাকা", method: "GET", path: "/aladdin/api/v1/zones/{{area.zone}}/area-list", listPath: "data.data", idPath: "area_id", namePath: "area_name", optional: true },
  ],
  book: {
    method: "POST", path: "/aladdin/api/v1/orders",
    body: {
      store_id: "{{fields.store_id | int}}", merchant_order_id: "{{order.number}}", recipient_name: "{{order.name | max:100}}", recipient_phone: "{{order.phone}}", recipient_address: "{{order.address | max:220}}",
      recipient_city: "{{area.city | int}}", recipient_zone: "{{area.zone | int}}", recipient_area: "{{area.area | int}}", delivery_type: 48, item_type: 2, special_instruction: "{{order.note | max:250}}",
      item_quantity: "{{order.quantity | int}}", item_weight: "{{order.weightKg | min:0.5}}", item_description: "{{order.items | max:250}}", amount_to_collect: "{{order.cod | wholetaka}}",
    },
    consignmentPath: "data.consignment_id", feePath: "data.delivery_fee",
  },
  status: { method: "GET", path: "/aladdin/api/v1/orders/{{consignmentId}}/info", statusPath: "data.order_status_slug,data.order_status" },
  statuses: {
    "order.created": "ignore", "order.updated": "ignore", "order.pickup-requested": "ignore", "order.assigned-for-pickup": "ignore", "order.pickup-failed": "check", "order.pickup-cancelled": "cancelled",
    "order.picked": "picked_up", "order.at-the-sorting-hub": "in_transit", "order.in-transit": "in_transit", "order.received-at-last-mile-hub": "in_transit", "order.assigned-for-delivery": "out_for_delivery",
    "order.delivered": "delivered", "order.partial-delivery": "check", "order.delivery-failed": "failed_attempt", "order.on-hold": "check", "order.returned": "returned", "order.paid-return": "returned", "order.exchanged": "check", "order.paid": "ignore",
    Pending: "ignore", "Pickup Requested": "ignore", "Assigned for Pickup": "ignore", "Pickup Failed": "check", "Pickup Cancelled": "cancelled", "Pickup Cancel": "cancelled", Picked: "picked_up", "At the Sorting HUB": "in_transit",
    "In Transit": "in_transit", "Received at Last Mile HUB": "in_transit", "Assigned for Delivery": "out_for_delivery", Delivered: "delivered", "Partial Delivery": "check", "Delivery Failed": "failed_attempt", "On Hold": "check",
    Return: "returning", Returned: "returned", "Paid Return": "returned", Exchange: "check",
  },
  webhook: {
    auth: { kind: "header", header: "X-Pathao-Signature" }, consignmentPath: "consignment_id", statusPath: "event", notePath: "reason", timePath: "timestamp,updated_at", feePath: "delivery_fee", collectedPath: "collected_amount",
    reply: { status: 202, headers: { "X-Pathao-Merchant-Webhook-Integration-Secret": "f3992ecc-59da-4cbe-a049-a13da2018d51" } },
  },
  trackingUrl: "https://merchant.pathao.com/tracking?consignment_id={{consignmentId}}&phone={{phone}}",
};

export const REDX: CourierDefinition = {
  key: "redx", name: "RedX", nameBn: "রেডএক্স", api: true, website: "https://redx.com.bd",
  help: "RedX panel → Developer: create an API access token", helpBn: "রেডএক্স প্যানেল → Developer: API access token তৈরি করুন",
  baseUrl: { live: "https://openapi.redx.com.bd/v1.0.0-beta", sandbox: "https://sandbox.redx.com.bd/v1.0.0-beta" },
  fields: [{ key: "access_token", label: "API access token", secret: true }, { key: "pickup_store_id", label: "Pickup store", labelBn: "পিকআপ স্টোর", store: true, optional: true }],
  headers: { "API-ACCESS-TOKEN": "Bearer {{fields.access_token}}" },
  test: { method: "GET", path: "/pickup/stores" },
  stores: { method: "GET", path: "/pickup/stores", listPath: "pickup_stores", idPath: "id", namePath: "name" },
  areas: [{ key: "area", label: "Delivery area", labelBn: "ডেলিভারি এলাকা", method: "GET", path: "/areas", listPath: "areas", idPath: "id", namePath: "name", match: "upazila" }],
  book: {
    method: "POST", path: "/parcel",
    body: {
      customer_name: "{{order.name | max:100}}", customer_phone: "{{order.phone}}", delivery_area: "{{area.area_name}}", delivery_area_id: "{{area.area | int}}", customer_address: "{{order.address}}",
      merchant_invoice_id: "{{order.number}}", cash_collection_amount: "{{order.cod | wholetaka | text}}", parcel_weight: "{{order.weightKg | grams}}", instruction: "{{order.note | max:250}}", value: "{{order.total | wholetaka}}",
      pickup_store_id: "{{fields.pickup_store_id | int}}",
    },
    consignmentPath: "tracking_id",
  },
  cancel: { method: "PATCH", path: "/parcels", body: { entity_type: "parcel-tracking-id", entity_id: "{{consignmentId}}", update_details: { property_name: "status", new_value: "cancelled", reason: "Cancelled by the shop" } } },
  status: { method: "GET", path: "/parcel/info/{{consignmentId}}", statusPath: "parcel.status", feePath: "parcel.charge" },
  statuses: {
    "pickup-pending": "ignore", "ready-for-delivery": "in_transit", "delivery-in-progress": "out_for_delivery", delivered: "delivered", "agent-hold": "check", "agent-returning": "returning", returned: "returned", "agent-area-change": "ignore",
    cancelled: "cancelled",
  },
  webhook: { auth: { kind: "url" }, consignmentPath: "tracking_number", statusPath: "status", notePath: "message_en", timePath: "timestamp" },
  trackingUrl: "https://redx.com.bd/track-global-parcel/?trackingId={{trackingCode}}",
};

/** Every database starts with these (db:seed). */
export const BUILTIN_COURIERS: readonly CourierDefinition[] = [MANUAL, STEADFAST, PATHAO, REDX];
