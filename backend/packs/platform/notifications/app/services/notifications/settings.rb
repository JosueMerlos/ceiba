module Notifications
  # The address messages are sent from; the visible name is always the company's.
  module Settings
    module_function

    def from_address = ApplicationMailer.sender_address
  end
end
