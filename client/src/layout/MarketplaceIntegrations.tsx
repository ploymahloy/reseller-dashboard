import { useEffect, useState } from "react";

import { request } from "@/api/request";
import { Button, TextField } from "@/components";
import type { ConnectionSettings, MarketplaceView } from "shared/marketplace.schema";

type MarketplacePage = { connections: MarketplaceView[] };

const emptyEbay = { fulfillment_policy_id: "", payment_policy_id: "", return_policy_id: "", merchant_location_key: "" };
const emptyWhatnot = { weight: "", length: "", width: "", height: "" };

export const MarketplaceIntegrations = () => {
  const [connections, setConnections] = useState<MarketplaceView[]>([]);
  const [whatnotToken, setWhatnotToken] = useState("");
  const [etsyProfile, setEtsyProfile] = useState("");
  const [ebay, setEbay] = useState(emptyEbay);
  const [whatnot, setWhatnot] = useState(emptyWhatnot);
  const [message, setMessage] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((current) => current + 1);

  useEffect(() => {
    return request<MarketplacePage>("/marketplace").then((result) => {
      if (!result.ok) return;
      setConnections(result.data.connections);
      const etsy = result.data.connections.find((connection) => connection.platform === "etsy");
      const ebayConnection = result.data.connections.find((connection) => connection.platform === "ebay");
      const whatnotConnection = result.data.connections.find((connection) => connection.platform === "whatnot");
      setEtsyProfile(etsy?.connected ? etsy.settings.etsy?.shipping_profile_id ?? "" : "");
      setEbay({
        fulfillment_policy_id: ebayConnection?.connected ? ebayConnection.settings.ebay?.fulfillment_policy_id ?? "" : "",
        payment_policy_id: ebayConnection?.connected ? ebayConnection.settings.ebay?.payment_policy_id ?? "" : "",
        return_policy_id: ebayConnection?.connected ? ebayConnection.settings.ebay?.return_policy_id ?? "" : "",
        merchant_location_key: ebayConnection?.connected ? ebayConnection.settings.ebay?.merchant_location_key ?? "" : "",
      });
      setWhatnot({
        weight: whatnotConnection?.connected && whatnotConnection.settings.whatnot ? String(whatnotConnection.settings.whatnot.weight) : "",
        length: whatnotConnection?.connected && whatnotConnection.settings.whatnot ? String(whatnotConnection.settings.whatnot.length) : "",
        width: whatnotConnection?.connected && whatnotConnection.settings.whatnot ? String(whatnotConnection.settings.whatnot.width) : "",
        height: whatnotConnection?.connected && whatnotConnection.settings.whatnot ? String(whatnotConnection.settings.whatnot.height) : "",
      });
    });
  }, [revision]);

  const connection = (platform: MarketplaceView["platform"]) =>
    connections.find((entry) => entry.platform === platform);

  const connect = (platform: "ebay" | "etsy") => {
    request<{ url: string }>(`/marketplace/${platform}/start`).then((result) => {
      if (!result.ok) {
        setMessage(platform === "ebay"
          ? "eBay app credentials are not configured."
          : "Etsy app credentials are not configured.");
        return;
      }
      window.location.assign(result.data.url);
    });
  };

  const saveWhatnot = () => {
    request<MarketplaceView>("/marketplace/whatnot", { method: "POST", body: { token: whatnotToken } }).then((result) => {
      setMessage(result.ok ? null : "Whatnot rejected that token.");
      if (result.ok) {
        setWhatnotToken("");
        reload();
      }
    });
  };

  const disconnect = (platform: MarketplaceView["platform"]) => {
    request<MarketplaceView>(`/marketplace/${platform}`, { method: "DELETE" }).then((result) => {
      if (result.ok) reload();
    });
  };

  const saveSettings = (platform: MarketplaceView["platform"], settings: ConnectionSettings) => {
    request<MarketplaceView>(`/marketplace/${platform}/settings`, { method: "PATCH", body: settings }).then((result) => {
      setMessage(result.ok ? "Marketplace defaults saved." : "Could not save marketplace defaults.");
      if (result.ok) reload();
    });
  };

  return (
    <section className="grid gap-3">
      {(["ebay", "etsy", "whatnot"] as const).map((platform) => {
        const current = connection(platform);
        const label = platform === "ebay" ? "eBay" : platform === "etsy" ? "Etsy" : "Whatnot";
        return (
          <div key={platform} className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body">{label}</span>
              <span className="text-caption text-fg-muted">{current?.connected ? "Connected" : "Not connected"}</span>
              {current?.connected ? (
                <Button variant="outline" onClick={() => disconnect(platform)}>Disconnect</Button>
              ) : platform === "whatnot" ? null : (
                <Button variant="outline" onClick={() => connect(platform)}>Connect</Button>
              )}
            </div>
            {platform === "whatnot" && !current?.connected && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-56 max-w-full">
                  <TextField label="Whatnot token" value={whatnotToken} onChange={(event) => setWhatnotToken(event.target.value)} />
                </div>
                <Button onClick={saveWhatnot}>Save token</Button>
              </div>
            )}
            {platform === "ebay" && current?.connected && (
              <div className="grid w-[22rem] max-w-full gap-2 sm:grid-cols-2">
                <TextField label="Fulfillment policy" value={ebay.fulfillment_policy_id} onChange={(event) => setEbay({ ...ebay, fulfillment_policy_id: event.target.value })} />
                <TextField label="Payment policy" value={ebay.payment_policy_id} onChange={(event) => setEbay({ ...ebay, payment_policy_id: event.target.value })} />
                <TextField label="Return policy" value={ebay.return_policy_id} onChange={(event) => setEbay({ ...ebay, return_policy_id: event.target.value })} />
                <TextField label="Ship-from location" value={ebay.merchant_location_key} onChange={(event) => setEbay({ ...ebay, merchant_location_key: event.target.value })} />
                <Button onClick={() => saveSettings("ebay", { ebay })}>Save eBay defaults</Button>
              </div>
            )}
            {platform === "etsy" && current?.connected && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-56 max-w-full">
                  <TextField label="Shipping profile" value={etsyProfile} onChange={(event) => setEtsyProfile(event.target.value)} />
                </div>
                <Button onClick={() => saveSettings("etsy", { etsy: { shop_id: current.external_account_id || current.settings.etsy?.shop_id || "shop", shipping_profile_id: etsyProfile } })}>Save Etsy defaults</Button>
              </div>
            )}
            {platform === "whatnot" && current?.connected && (
              <div className="grid w-[22rem] max-w-full gap-2 sm:grid-cols-2">
                <TextField label="Weight (oz)" value={whatnot.weight} onChange={(event) => setWhatnot({ ...whatnot, weight: event.target.value })} />
                <TextField label="Length" value={whatnot.length} onChange={(event) => setWhatnot({ ...whatnot, length: event.target.value })} />
                <TextField label="Width" value={whatnot.width} onChange={(event) => setWhatnot({ ...whatnot, width: event.target.value })} />
                <TextField label="Height" value={whatnot.height} onChange={(event) => setWhatnot({ ...whatnot, height: event.target.value })} />
                <Button onClick={() => saveSettings("whatnot", {
                  whatnot: {
                    weight: Number(whatnot.weight),
                    weight_unit: "ounce",
                    length: Number(whatnot.length),
                    width: Number(whatnot.width),
                    height: Number(whatnot.height),
                    dimension_unit: "inch",
                  },
                })}>Save Whatnot defaults</Button>
              </div>
            )}
          </div>
        );
      })}
      {message && <p role="status" className="text-caption text-fg-muted">{message}</p>}
    </section>
  );
};
