CREATE INDEX "FoodOrder_courierUserId_status_idx" ON "FoodOrder" ("courierUserId", "status");
CREATE INDEX "LogisticsV2Record_active_courier_idx" ON "LogisticsV2Record" ((payload ->> 'courierId'))
  WHERE kind = 'order' AND payload ->> 'deliveredAt' IS NULL AND payload ->> 'status' <> 'CANCELLED';
