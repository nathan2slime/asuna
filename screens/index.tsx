import { Text, View } from "nsh";
import { ThemeDropdown } from "~/components/theme-dropdown";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  toast,
} from "~/components/yan";

export const Index = () => {
  return (
    <View class="flex-1 w-full h-full">
      <Button
        onPress={() =>
          toast({
            title: "Mochi-chan says hi",
            variant: "success",
            description: "She saved you a seat by the window.",
          })
        }
      >
        Say hi
      </Button>

      <ThemeDropdown />

      <Accordion type="single" collapsible defaultValue="keep" class="max-w-md">
        <AccordionItem value="keep">
          <AccordionTrigger>
            <Text>How long does mochi keep?</Text>
          </AccordionTrigger>
          <AccordionContent>
            <Text>
              A day at room temperature. After that it goes firm, so warm it for a few seconds and
              it turns soft again.
            </Text>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="freeze">
          <AccordionTrigger>
            <Text>Can I freeze it?</Text>
          </AccordionTrigger>
          <AccordionContent>
            <Text>
              Yes. Wrap each piece, freeze it, and let it thaw on the counter for an hour.
            </Text>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="share">
          <AccordionTrigger>
            <Text>Do I have to share?</Text>
          </AccordionTrigger>
          <AccordionContent>
            <Text>Mochi-chan says yes. ぷにっ</Text>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </View>
  );
};
