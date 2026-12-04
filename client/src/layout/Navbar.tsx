import { useState, type JSX, type ReactNode } from "react";
import { NavLink, useMatch } from "react-router";

import { Button, Dialog, DialogBody, DialogDescription, DialogTitle, Icon, NavItem, PlusIcon, TopBar, UploadForm } from "@/components";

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
    const [isUploadDialogOpen, setDialogOpen] = useState(false);

    const actionButton: JSX.Element = (
        <Button onClick={() => setDialogOpen(true)}>
            <Icon><PlusIcon /></Icon>
            Upload
        </Button>
    )

    return (
        <>
            <Dialog open={isUploadDialogOpen} onClose={() => setDialogOpen(false)}>
                <DialogBody>
                    <DialogTitle className="text-center text-3xl sm:text-2xl">Upload</DialogTitle>
                    <DialogDescription>
                        <UploadForm open={isUploadDialogOpen} />
                    </DialogDescription>
                </DialogBody>
            </Dialog>
            <TopBar wordmark="Reseller Dashboard" label="Primary" actions={actionButton}>
                <RoutedNavItem to="/inventory" end>
                    Inventory
                </RoutedNavItem>
                <RoutedNavItem to="/acquisitions">Acquisitions</RoutedNavItem>
                <RoutedNavItem to="/listings">Listings</RoutedNavItem>
            </TopBar>
        </>
    )
}
