package vn.tibishop.payment;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.testcontainers.kafka.KafkaContainer;

import org.springframework.beans.factory.annotation.Autowired;

import vn.tibishop.payment.outbox.OutboxRelay;
import vn.tibishop.payment.outbox.OutboxRepository;
import vn.tibishop.payment.outbox.PaymentEventType;
import vn.tibishop.payment.support.IntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;

class OutboxRelayIntegrationTest extends IntegrationTest {

	@Autowired
	private OutboxRelay relay;

	@Autowired
	private OutboxRepository outbox;

	@Autowired
	private KafkaContainer kafka;

	@Test
	void publishesEventsKeyedByOrderWithTheirIdsAndMarksThemPublished() {
		UUID eventId = append("order1", PaymentEventType.PaymentSucceeded);

		assertThat(this.relay.publishBatch()).isOne();
		assertThat(this.relay.publishBatch()).isZero();

		ConsumerRecord<String, String> record = consume(Set.of(eventId)).get(eventId).get(0);
		assertThat(record.key()).isEqualTo("order1");
		assertThat(record.value()).contains(eventId.toString());
		assertThat(new String(record.headers().lastHeader("eventType").value(), StandardCharsets.UTF_8))
			.isEqualTo("PaymentSucceeded");
		assertThat(this.jdbc.sql("SELECT count(*) FROM outbox WHERE published_at IS NULL").query(Long.class).single())
			.isZero();
	}

	@Test
	void parallelRelaysPublishEachEventExactlyOnce() {
		List<UUID> ids = new ArrayList<>();
		for (int i = 0; i < 350; i++) {
			ids.add(append("order" + (i % 7), PaymentEventType.PaymentSucceeded));
		}

		List<CompletableFuture<Integer>> relays = new ArrayList<>();
		for (int r = 0; r < 4; r++) {
			relays.add(CompletableFuture.supplyAsync(() -> {
				int published = 0;
				int n;
				while ((n = this.relay.publishBatch()) > 0) {
					published += n;
				}
				return published;
			}));
		}
		int total = relays.stream().mapToInt(CompletableFuture::join).sum();

		assertThat(total).isEqualTo(350);
		Map<UUID, List<ConsumerRecord<String, String>>> received = consume(Set.copyOf(ids));
		assertThat(received.keySet()).containsExactlyInAnyOrderElementsOf(ids);
		assertThat(received.values()).allSatisfy((copies) -> assertThat(copies).hasSize(1));
	}

	private UUID append(String orderId, PaymentEventType type) {
		UUID eventId = UUID.randomUUID();
		this.outbox.append(eventId, orderId, type, "{\"eventId\":\"" + eventId + "\"}", START);
		return eventId;
	}

	/** Reads the topic from the start until every expected event (and its duplicates) has arrived. */
	private Map<UUID, List<ConsumerRecord<String, String>>> consume(Set<UUID> expected) {
		Properties config = new Properties();
		config.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, this.kafka.getBootstrapServers());
		config.put(ConsumerConfig.GROUP_ID_CONFIG, "test-" + UUID.randomUUID());
		config.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
		Map<UUID, List<ConsumerRecord<String, String>>> received = new HashMap<>();
		try (KafkaConsumer<String, String> consumer = new KafkaConsumer<>(config, new StringDeserializer(),
				new StringDeserializer())) {
			consumer.subscribe(List.of("payment.events"));
			long deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos();
			int quietPolls = 0;
			while (System.nanoTime() < deadline && quietPolls < 3) {
				var records = consumer.poll(Duration.ofMillis(500));
				for (ConsumerRecord<String, String> record : records) {
					UUID id = UUID.fromString(
							new String(record.headers().lastHeader("eventId").value(), StandardCharsets.UTF_8));
					if (expected.contains(id)) {
						received.computeIfAbsent(id, (k) -> new ArrayList<>()).add(record);
					}
				}
				quietPolls = (received.keySet().containsAll(expected) && records.isEmpty()) ? quietPolls + 1 : 0;
			}
		}
		return received.entrySet()
			.stream()
			.collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
	}

}
