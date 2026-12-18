import { useState, type ReactNode } from "react";
import { Link, useLocation, useMatch, useNavigate, useSearchParams } from "react-router";

import { Button, Icon, NavItem, PlusIcon, SettingsIcon, TopBar } from "@/components";
import { focusRing } from "@/components/styles";
import { useSession } from "@/auth/SessionGate";
import { logout } from "@/auth/session";
import { cx } from "@/utils/cx";
import { BrandIcon } from "./BrandIcon";
import { SettingsSlideout } from "./SettingsSlideout";

const BrandWordmark = () => (
    <>
        <span
            className="inline-flex size-8 text-black lg:hidden dark:text-white"
            role="img"
            aria-label="Reseller Dashboard"
        >
            <BrandIcon />
        </span>
        <span className="hidden lg:inline">Reseller Dashboard</span>
    </>
);

const menuItemClass = cx(
    "inline-flex h-9 w-full cursor-pointer items-center rounded-md px-3 font-sans text-[length:var(--text-body)] leading-[var(--text-body--line-height)] font-medium text-fg-muted",
    "hover:bg-neutral-100 hover:text-fg active:bg-neutral-200 active:text-fg",
    "dark:hover:bg-neutral-800 dark:active:bg-neutral-700",
    focusRing,
)

type RoutedNavItemProps = {
    to: string
    end?: boolean
    current?: boolean
    children: ReactNode
}

const RoutedNavItem = ({ to, end = false, current, children }: RoutedNavItemProps) => {
    const match = useMatch({ path: to, end })

    return (
        <NavItem as={Link} to={to} current={current ?? match != null}>
            {children}
        </NavItem>
    )
}

const listingEditorNavCurrent = (tab: "queue" | "listings", pathname: string, from: string | null) => {
    const onEditor = /^\/listings\/[^/]+$/.test(pathname)
    if (tab === "queue") return pathname === "/queue" || (onEditor && from === "queue")
    return pathname === "/listings" || (onEditor && from === "listings")
}

export const Navbar = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const from = searchParams.get("from");
    const [settingsOpen, setSettingsOpen] = useState(false);
    const { setSession } = useSession();

    const signOut = async () => {
        await logout();
        setSession(null);
        navigate("/login");
    };

    return (
        <>
            <TopBar
                wordmark={<BrandWordmark />}
                label="Primary"
                utility={
                    <div className="flex items-center gap-1">
                        <Button
                            variant="ghost"
                            className="size-9 px-0!"
                            aria-label="Settings"
                            onClick={() => setSettingsOpen(true)}
                        >
                            <Icon size="sm">
                                <SettingsIcon />
                            </Icon>
                        </Button>
                        <Button variant="ghost" onClick={() => void signOut()}>
                            Log out
                        </Button>
                    </div>
                }
                menuUtility={
                    <>
                        <button
                            type="button"
                            className={menuItemClass}
                            onClick={() => setSettingsOpen(true)}
                        >
                            Settings
                        </button>
                        <button
                            type="button"
                            className={menuItemClass}
                            onClick={() => void signOut()}
                        >
                            Log out
                        </button>
                    </>
                }
                actions={
                    <Button onClick={() => navigate("/upload")}>
                        <Icon><PlusIcon /></Icon>
                        Upload
                    </Button>
                }
            >
                <RoutedNavItem to="/acquisitions">Acquisitions</RoutedNavItem>
                <RoutedNavItem to="/queue" end current={listingEditorNavCurrent("queue", location.pathname, from)}>Queue</RoutedNavItem>
                <RoutedNavItem to="/listings" end current={listingEditorNavCurrent("listings", location.pathname, from)}>Listings</RoutedNavItem>
                <RoutedNavItem to="/reports">Reports</RoutedNavItem>
            </TopBar>
            <SettingsSlideout open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </>
    )
}
