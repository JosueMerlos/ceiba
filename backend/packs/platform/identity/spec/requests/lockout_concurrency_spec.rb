require "rails_helper"

# Real race: five wrong passwords at once, with committed transactions.
RSpec.describe "Fallos de login en paralelo" do
  self.use_transactional_tests = false

  after { ApplicationRecord.connection.delete("DELETE FROM sign_in_lockouts") }

  it "cinco fallos simultáneos cuentan cinco" do
    barrier = Concurrent::CyclicBarrier.new(5)

    Array.new(5) do
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          Identity::Lockout.new("ana@ceiba.test").record_failure
        end
      end
    end.each(&:join)

    expect(Identity::SignInLockout.sole).to have_attributes(failures: 5, locked_until: be_present)
  end
end
