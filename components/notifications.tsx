import { BellBold } from "icon-solar";
import { Text, View } from "nsh";
import { Icon } from "nsh-icon";

import {
  Button,
  Input,
  Label,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "~/components/yan";

export const Notifications = () => {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button color="coral" variant="ghost" class="rounded-none h-9" size="icon" sfx={false}>
          <Icon icon={BellBold} />
        </Button>
      </PopoverTrigger>
      <PopoverContent tail class="flex flex-col gap-3">
        <Text class="text-base font-black">A new friend!</Text>
        <View class="flex flex-col gap-2">
          <Label htmlFor="popover-demo-name">Name</Label>
          <Input id="popover-demo-name" defaultValue="Daifuku" />
        </View>
        <PopoverClose asChild>
          <Button size="sm" sfx="よろしく！" className="self-end">
            Save
          </Button>
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
};
