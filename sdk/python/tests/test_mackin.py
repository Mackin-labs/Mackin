import os
import pytest
import pytest_asyncio

from mackin import MackinStore

TEST_DB = "./test-mackin.db"


def cleanup():
    if os.path.exists(TEST_DB):
        os.unlink(TEST_DB)


@pytest_asyncio.fixture
async def store():
    cleanup()
    s = MackinStore(session_id="test-session", db_path=TEST_DB)
    yield s
    await s.close()
    cleanup()


@pytest.mark.asyncio
async def test_write_and_read(store):
    entry = await store.write(
        agent="researcher",
        decision="use source A",
        reasoning="it is more recent and authoritative",
        confidence=0.9,
        tags=["source-selection"],
    )

    assert entry.agent_id == "researcher"
    assert entry.decision == "use source A"
    assert entry.confidence == 0.9
    assert entry.id
    assert entry.embedding
    assert len(entry.embedding) > 0


@pytest.mark.asyncio
async def test_filter_by_tags(store):
    await store.write(agent="a1", decision="d1", reasoning="r1", tags=["finance"], confidence=0.8)
    await store.write(agent="a2", decision="d2", reasoning="r2", tags=["tech"], confidence=0.7)
    await store.write(agent="a3", decision="d3", reasoning="r3", tags=["finance"], confidence=0.6)

    results = await store.read(agent="reader", filter={"tags": ["finance"]})

    assert len(results) == 2
    assert all("finance" in (r.tags or []) for r in results)


@pytest.mark.asyncio
async def test_conflict_detection(store):
    await store.write(
        agent="agent-a",
        decision="the market size is $47 billion",
        reasoning="based on IEA report",
        confidence=0.9,
        tags=["market-size"],
    )
    await store.write(
        agent="agent-b",
        decision="the market size is $52 billion",
        reasoning="based on bottom-up analysis",
        confidence=0.75,
        tags=["market-size"],
    )

    conflicts = await store.conflicts(topic="market size")

    assert len(conflicts) >= 1
    assert conflicts[0].entry_a.agent_id != conflicts[0].entry_b.agent_id


@pytest.mark.asyncio
async def test_trace_order(store):
    await store.write(agent="a1", decision="first", reasoning="r1")
    await store.write(agent="a2", decision="second", reasoning="r2")
    await store.write(agent="a3", decision="third", reasoning="r3")

    trace = await store.trace()

    assert len(trace) == 3
    assert trace[0].decision == "first"
    assert trace[1].decision == "second"
    assert trace[2].decision == "third"


@pytest.mark.asyncio
async def test_works_without_api_key(store):
    entry = await store.write(
        agent="test",
        decision="test decision",
        reasoning="test reasoning",
    )

    assert entry.embedding
    assert len(entry.embedding) == 64
