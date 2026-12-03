import { FoodHeader } from "../../../components/food-header";
import { FoodGroupJoinClient } from "../../../components/food-group-join-client";
/* BAZAARA_PLATFORM_SYNC_SERVER_V1 */
import ServerSync from "../../../../../packages/platform-sync/src/ServerSync";

export default async function GroupPage({params}:{params:Promise<{token:string}>}){const{token}=await params;return <><ServerSync topics={["food.catalog","food.orders"]}/>{<div className="food-shell"><FoodHeader/><main className="food-page"><FoodGroupJoinClient token={token}/></main></div>}</>}
