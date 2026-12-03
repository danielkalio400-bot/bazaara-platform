import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ApiError, groceryApi } from "@/lib/api";
import { signInWithBazId } from "@/lib/auth";
import { groceryPalette } from "./theme";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../../packages/platform-sync/src/native";


type WishlistBody = { products: Array<{ id: string }> };

export function GroceryWishlistHeart({
  productId,
  variantId,
  returnTo = "/(tabs)",
  size = 34,
}: {
  productId: string;
  variantId?: string | null;
  returnTo?: string;
  size?: number;
}) {
const __bzEffectGuard0=useSyncGuard();

  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    let active = true;

    void groceryApi
      .get<WishlistBody>("/v1/shopping/wishlist", {
        query: { vertical: "GROCERY" },
        cache: "no-store",
      })
      .then((body) => {
        if (active) ((value:Parameters<typeof setSaved>[0])=>__bzEffectCurrent0()?setSaved(value):undefined)(body.products.some((product) => product.id === productId));
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [productId],["account","commerce.orders","commerce.catalog","commerce.account","wallet","notifications","support"],{...(groceryApi.syncOptions()),onAccessLost:()=>{__bzEffectGuard0();setSaved(false);}});

  async function toggle() {
    if (busy) return;
    const previous = saved;
    const next = !previous;
    setBusy(true);
    setSaved(next);

    try {
      const body = next
        ? await groceryApi.put<WishlistBody>(
            `/v1/shopping/wishlist/${encodeURIComponent(productId)}`,
            variantId ? { variantId } : {},
            { query: { vertical: "GROCERY" } },
          )
        : await groceryApi.delete<WishlistBody>(
            `/v1/shopping/wishlist/${encodeURIComponent(productId)}`,
            { query: { vertical: "GROCERY" } },
          );

      setSaved(body.products.some((product) => product.id === productId));
    } catch (cause) {
      setSaved(previous);
      if (cause instanceof ApiError && cause.status === 401) {
        await signInWithBazId(returnTo);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? "Remove from saved groceries" : "Save grocery"}
      accessibilityState={{ selected: saved, busy }}
      disabled={busy}
      onPress={() => void toggle()}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: Math.round(size / 3),
        backgroundColor: saved ? "rgba(47,143,98,.15)" : "rgba(5,17,14,.82)",
      }}
    >
      <View style={{ opacity: busy ? 0.55 : 1 }}>
        <Text
          style={{
            color: saved ? groceryPalette.success : "#D9E7DF",
            fontSize: Math.round(size * 0.57),
            lineHeight: Math.round(size * 0.62),
          }}
        >
          {saved ? "♥" : "♡"}
        </Text>
      </View>
    </Pressable>
  );
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
