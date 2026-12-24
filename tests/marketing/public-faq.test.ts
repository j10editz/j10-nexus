import {describe,it,expect} from "vitest";
import {jobsToCover,missedMoney} from "../../lib/marketing/missed-money";
import {answerPublicQuestion} from "../../lib/marketing/public-faq";
describe("public FAQ boundaries",()=>{
 it("answers the actual question",()=>{expect(answerPublicQuestion("pricing")).toMatch(/\$199.*\$99\/month.*\$299.*\$149\/month/);expect(answerPublicQuestion("trial")).toContain("approve Outcome Onboarding");expect(answerPublicQuestion("trial")).not.toEqual(answerPublicQuestion("pricing"));});
 it("never pretends to operate an account",()=>{expect(answerPublicQuestion("rotate my API key")).toContain("cannot access accounts");expect(answerPublicQuestion("book an appointment")).toContain("does not create a real appointment");});
 it("does not claim features that are still rolling out",()=>{expect(answerPublicQuestion("do you text back missed calls?")).toContain("not live for everyone yet");expect(answerPublicQuestion("google reviews")).toContain("being rolled out");});
 it("multiplies the visitor's own numbers",()=>{expect(missedMoney(6,350,30)).toBe(2730);expect(jobsToCover(149,350)).toBe(1);expect(jobsToCover(149,100)).toBe(2);});
 it("does not invent answers to unsupported questions",()=>{expect(answerPublicQuestion("what is my revenue today?")).toContain("cannot access your workspace");});
});
