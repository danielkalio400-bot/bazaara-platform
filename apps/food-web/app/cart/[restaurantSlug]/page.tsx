import { FoodHeader } from "../../../components/food-header";
import { FoodCartClient } from "../../../components/food-cart-client";
/* BAZAARA_PLATFORM_SYNC_SERVER_V1 */
import ServerSync from "../../../../../packages/platform-sync/src/ServerSync";


export default async function CartPage({ params }: { params: Promise<{ restaurantSlug: string }> }) {
  const { restaurantSlug } = await params;
  return <><ServerSync topics={["food.catalog","food.orders"]}/>{<div className="food-shell"><FoodHeader cartRestaurantSlug={restaurantSlug}/><main className="food-page"><FoodCartClient restaurantSlug={restaurantSlug}/></main></div>}</>;
}
