package dev.neuralhub.neuralagent;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SettledTest {
    private static final long SENT = 1_000_000, LATER = SENT + 60_000;

    @Test
    public void goesOnceItIsNotTrueAnyMore() {
        assertTrue("answered at the computer", Settled.over("waiting", "w", SENT, LATER));
        assertTrue(Settled.over("waiting", "i", SENT, LATER));
        assertTrue("read at the computer", Settled.over("done", "i", SENT, LATER));
        assertTrue("started again", Settled.over("error", "w", SENT, LATER));
    }

    @Test
    public void staysWhileItIsTrueOrNotKnown() {
        assertFalse(Settled.over("waiting", "n", SENT, LATER));
        assertFalse(Settled.over("done", "d", SENT, LATER));
        assertFalse(Settled.over("error", "e", SENT, LATER));
        assertFalse("not in the summary (it lists at most 12)", Settled.over("waiting", null, SENT, LATER));
    }

    @Test
    public void anEndedAgentWaitsForNobodyButItsResultStays() {
        assertTrue(Settled.over("waiting", Settled.GONE, SENT, LATER));
        assertFalse(Settled.over("done", Settled.GONE, SENT, LATER));
        assertFalse(Settled.over("error", Settled.GONE, SENT, LATER));
    }

    @Test
    public void anOlderSummaryDoesNotTakeAFreshOneAway() {
        assertFalse(Settled.over("waiting", "w", SENT, SENT - 5000));
        assertFalse(Settled.over("waiting", "w", SENT, SENT + Settled.MARGIN_MS - 1));
    }
}
