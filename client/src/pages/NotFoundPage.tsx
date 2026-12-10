import { Link } from "react-router";
import { focusRing } from "@/components/styles";
import { cx } from "@/utils/cx";

export const NotFoundPage = () => {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <h1 className="text-heading text-fg">Page Not Found</h1>
            <Link
                to="/"
                className={cx(
                    "inline-flex h-9 items-center justify-center rounded-md bg-brand-solid px-3 font-sans text-[length:var(--text-body)] leading-[var(--text-body--line-height)] font-medium text-on-brand",
                    "hover:bg-brand-700 active:bg-brand-800",
                    focusRing,
                )}
            >
                Go to home
            </Link>
        </div>
    )
}
