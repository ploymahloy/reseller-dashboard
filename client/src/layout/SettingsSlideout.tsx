import { SidePanel } from "@/components";
import { ThemeToggle } from "./ThemeToggle";
import { MarketplaceIntegrations } from "./MarketplaceIntegrations";

type SettingsSlideoutProps = {
  open: boolean;
  onClose: () => void;
};

export const SettingsSlideout = ({ open, onClose }: SettingsSlideoutProps) => {
  return (
    <SidePanel open={open} onClose={onClose} title="Settings" fitContent>
      <div className="grid w-max max-w-full gap-6">
        <section className="grid gap-3">
          <h3 className="text-label">Appearance</h3>
          <ThemeToggle />
        </section>
        <section className="grid gap-3">
          <h3 className="text-label">Market integrations</h3>
          <MarketplaceIntegrations />
        </section>
      </div>
    </SidePanel>
  );
};
