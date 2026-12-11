import type { JSX, ReactNode } from "react";
import { NavLink, useMatch, useNavigate } from "react-router";

import { Button, Icon, NavItem, PlusIcon, TopBar } from "@/components";
import { ThemeToggle } from "./ThemeToggle";

type RoutedNavItemProps = {
    to: string
    end?: boolean
    children: ReactNode
}

const RoutedNavItem = ({ to, end = false, children }: RoutedNavItemProps) => {
    const match = useMatch({ path: to, end })

    return (
        <NavItem as={NavLink} to={to} end={end} current={match != null}>
            {children}
        </NavItem>
    )
}

export const Navbar = () => {
    const navigate = useNavigate();

    const actions: JSX.Element = (
        <>
            <ThemeToggle />
            <Button onClick={() => navigate("/upload")}>
                <Icon><PlusIcon /></Icon>
                Upload
            </Button>
        </>
    )

    return (
        <TopBar wordmark="Reseller Dashboard" label="Primary" actions={actions}>
            <RoutedNavItem to="/acquisitions">Acquisitions</RoutedNavItem>
            <RoutedNavItem to="/listings">Listings</RoutedNavItem>
        </TopBar>
    )
}
