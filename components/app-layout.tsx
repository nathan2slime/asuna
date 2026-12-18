import { type JSX, Text, View } from "nsh";
import { isAvailable as isDesktop } from "nsh/desktop";
import { isAvailable as isMobile } from "nsh/mobile";
import { Icon } from "nsh-icon";
import { AppTitleBar } from "~/components/app-title-bar";
import { ThemeDropdown } from "~/components/theme-dropdown";
import { Toaster, YanEffects } from "~/components/yan";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
} from "~/components/yan/sidebar";
import { TabBar, TabBarItem } from "~/components/yan/tabbar";
import { useNavigation } from "~/hooks/use-navigation";
import { pages } from "~/pages";

type LayoutProps = { children: JSX.Element };

const DesktopLayout = (props: LayoutProps) => {
  const { path, navigate } = useNavigation();

  return (
    <>
      <AppTitleBar />
      <View class="flex-1 flex-row w-full min-h-0">
        <SidebarProvider defaultOpen intensity="subtle">
          <Sidebar border={false} tooltip={false} variant="sidebar" collapsible="none">
            <SidebarContent>
              <SidebarGroup>
                <SidebarMenu testID="app-sidebar">
                  {pages.map((page) => (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        icon={<Icon icon={page.icon} />}
                        label={page.label}
                        accessibilityLabel={page.label}
                        color={page.color}
                        intensity="kawaii"
                        fx={{ shapes: ["puff"] }}
                        isActive={path() === page.path}
                        href={page.path}
                        openWith="app"
                        onOpen={({ href }) => navigate(href)}
                      />
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            </SidebarContent>

            <SidebarRail />
          </Sidebar>
          <SidebarInset>{props.children}</SidebarInset>
        </SidebarProvider>
      </View>
    </>
  );
};

const MobileLayout = (props: LayoutProps) => {
  const { path, navigate } = useNavigation();

  return (
    <>
      {props.children}
      <TabBar testID="app-tabbar" value={path()} onValueChange={navigate}>
        {pages.map((page) => (
          <TabBarItem
            value={page.path}
            label={page.label}
            icon={<Icon icon={page.icon} size={24} />}
            color={page.color}
          />
        ))}
      </TabBar>
    </>
  );
};

export const AppLayout = (props: LayoutProps) => {
  return (
    <View
      testID="app-layout"
      class="bg-background h-screen w-screen flex flex-col font-sans text-foreground"
    >
      {isDesktop ? (
        <DesktopLayout>{props.children}</DesktopLayout>
      ) : isMobile ? (
        <MobileLayout>{props.children}</MobileLayout>
      ) : (
        props.children
      )}

      <Toaster position="bottomRight" intensity="kawaii" paws={true} limit={4} />
      <YanEffects />
    </View>
  );
};
