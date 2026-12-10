import { useCallback, useState, type JSX, type ReactNode } from "react";
import { NavLink, useMatch } from "react-router";

import { Button, Dialog, DialogBody, DialogClose, DialogTitle, Icon, NavItem, PlusIcon, TopBar, UploadForm } from "@/components";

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
    const closeUploadDialog = useCallback(() => setDialogOpen(false), []);

    const actionButton: JSX.Element = (
        <Button onClick={() => setDialogOpen(true)}>
            <Icon><PlusIcon /></Icon>
            Upload
        </Button>
    )

    return (
        <>
            <Dialog open={isUploadDialogOpen} onClose={closeUploadDialog}>
                <div className="flex items-start gap-3 p-4">
                    <DialogTitle className="min-w-0 flex-1">Upload</DialogTitle>
                    <DialogClose />
                </div>
                <DialogBody>
                    <UploadForm open={isUploadDialogOpen} onSuccess={closeUploadDialog} />
                </DialogBody>
            </Dialog>
            <TopBar wordmark="Reseller Dashboard" label="Primary" actions={actionButton}>
                <RoutedNavItem to="/acquisitions">Acquisitions</RoutedNavItem>
                <RoutedNavItem to="/listings">Listings</RoutedNavItem>
            </TopBar>
        </>
    )
}
