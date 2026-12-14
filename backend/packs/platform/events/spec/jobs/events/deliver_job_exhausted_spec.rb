require "rails_helper"

RSpec.describe Events::DeliverJob do # rubocop:disable RSpec/SpecFilePathFormat
  describe "al agotar los reintentos" do
    let(:organization) { create(:organization) }
    let(:event_name) { "test.thing_happened.v1" }
    let(:seen) { [] }
    let!(:outbox_event) { create_in(organization, :outbox_event, name: event_name, payload: { "thing_id" => "t-1" }) }

    def exhaust(subscriber, org: organization.id, args: [ outbox_event.id, subscriber ])
      job = { "class" => described_class.name, "args" => args, "organization_id" => org }
      described_class.sidekiq_retries_exhausted_block.call(job, RuntimeError.new("caído"))
    end

    it "llama a on_exhausted del suscriptor con el evento, dentro del tenant del evento", :aggregate_failures do
      calls = seen
      Events.subscribe(event_name, as: "test.exhausted", handler: ->(_event) { },
                                   on_exhausted: ->(event) { calls << [ event.id, ActsAsTenant.current_tenant&.id ] })

      exhaust("test.exhausted")

      expect(seen).to eq([ [ outbox_event.id, organization.id ] ])
    end

    it "un suscriptor sin on_exhausted no hace nada" do
      Events.subscribe(event_name, as: "test.plain") { |_event| nil }

      expect { exhaust("test.plain") }.not_to raise_error
    end

    it "un suscriptor desconocido (el camino :kill) o un evento inexistente no fallan", :aggregate_failures do
      expect { exhaust("test.unknown") }.not_to raise_error
      expect { exhaust("test.unknown", args: [ SecureRandom.uuid, "test.unknown" ]) }.not_to raise_error
    end

    it "un job sin organización o de una organización inexistente no hace nada", :aggregate_failures do
      expect { exhaust("test.unknown", org: nil) }.not_to raise_error
      expect { exhaust("test.unknown", org: SecureRandom.uuid) }.not_to raise_error
    end
  end
end
