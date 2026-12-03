import { FoodHeader } from "../../../components/food-header";
import { FoodOrderDetailClient } from "../../../components/food-order-detail-client";
/* BAZAARA_PLATFORM_SYNC_SERVER_V1 */
import ServerSync from "../../../../../packages/platform-sync/src/ServerSync";

export default async function OrderDetailPage({params}:{params:Promise<{orderId:string}>}){const{orderId}=await params;return <><ServerSync topics={["food.catalog","food.orders"]}/>{<div className="food-shell"><FoodHeader/><main className="food-page"><FoodOrderDetailClient orderId={orderId}/></main></div>}</>}
